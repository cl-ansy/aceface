import type { CardName, PlayerWallet } from "@aceface/engine";
import type { SeatNumber, TableState } from "@aceface/engine/blackjack";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import { z } from "zod";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";
import { createGuest, ORIGIN, stubTurnstile } from "./guest.ts";
import type { Guest } from "./guest.ts";
import { setRealTimeout } from "./holds.ts";
import { acceptAll, changeBalance, refuseLedger } from "./ledger.ts";
import { failures } from "./logs.ts";
import { blackjackTable, joinTable, stackTable } from "./seats.ts";
import type { TablePlayer } from "./seats.ts";
import { LOBBY_BLACKJACK, openTestLobby } from "./testLobby.ts";
import { waitFor } from "./waitFor.ts";
import { openWallet } from "../money.ts";
import type { LedgerTableSession } from "../money.ts";
import { requestPool } from "../postgres.ts";
import type { OutboxItem } from "../table/outboxItems.ts";
import { RETRY_MS } from "../table/retries.ts";
import type { PendingSit } from "../table/tableStorage.ts";

export const BET_CENTS = 1000;
export const FULL_WALLET: PlayerWallet = {
  balanceCents: STARTING_GRANT_CENTS,
  debtCents: 0,
  isBankruptToday: false,
  tableId: null,
};
export const EMPTY_WALLET: PlayerWallet = {
  balanceCents: 0,
  debtCents: 0,
  isBankruptToday: false,
  tableId: null,
};
/** All of the player's money is at the blackjack table. */
export const AT_TABLE_WALLET: PlayerWallet = {
  ...EMPTY_WALLET,
  tableId: LOBBY_BLACKJACK,
};
/** Longer than any deal takes to land, and shorter than a turn. */
export const DEAL_LANDED_MS = 10_000;
/** Longer than any deal and the turn after it. */
export const TURN_OVER_MS = 60_000;
/** Long enough for a full outbox, whose rounds go one by one, and shorter than Vitest's limit for a test. */
export const OUTBOX_SENT_MS = 4000;

// Seats 3 and 5 get 20 and 18. The dealer shows 6 with a 10 under it and busts on the 9.
export const BOTH_WIN_SHOE: ReadonlyArray<CardName> = [
  "ST",
  "S9",
  "D6",
  "HT",
  "D9",
  "CT",
  "C9",
];
// Seat 3 gets 11, stands, and loses to the dealer's 9, 7 and 2.
export const LOSING_SHOE: ReadonlyArray<CardName> = [
  "H5",
  "S9",
  "D6",
  "C7",
  "H2",
];

export const WALLET_READ = /FROM wallets/;
export const NAMES_READ = /coalesce\("username"/;
export const PAYOUT = /record_entries/;

export const db = requestPool();

let players: Array<TablePlayer> = [];

/** Has each of the file's tests start at an empty blackjack table and close its sockets. */
export function setUpBlackjackTable(): void {
  beforeAll(openTestLobby);

  afterAll(() => db.end());

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    stubTurnstile(true);
    await stackTable(BOTH_WIN_SHOE);
  });

  afterEach(async () => {
    for (const { socket } of players) {
      socket.close();
    }
    players = [];
    await waitFor(async () => {
      const open = await runInDurableObject(
        blackjackTable(),
        (_, state) => state.getWebSockets().length,
      );
      expect(open).toBe(0);
    });
    await acceptAll();
    await acceptStorage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
}

export async function join(cookie: string): Promise<TablePlayer> {
  const player = await joinTable(cookie);
  players.push(player);
  return player;
}

/** A new guest in a seat, with their join already read. */
export async function seated(
  seat: SeatNumber,
): Promise<{ guest: Guest; player: TablePlayer }> {
  const guest = await createGuest();
  const player = await join(guest.cookie);
  player.sit(seat);
  await player.until("seatJoined");
  return { guest, player };
}

/** Seats 3 and 5 in a round, with seat 3 to act once the deal lands. */
export async function dealtRound(shoeTop = BOTH_WIN_SHOE) {
  await stackTable(shoeTop);
  const three = await seated(3);
  const five = await seated(5);
  three.player.act(3, { type: "bet", amountCents: BET_CENTS });
  five.player.act(5, { type: "bet", amountCents: BET_CENTS });
  await Promise.all([
    three.player.until("turnStarted"),
    five.player.until("turnStarted"),
  ]);
  vi.advanceTimersByTime(DEAL_LANDED_MS);
  return { three, five };
}

type StoredTableSession = {
  readonly ref: string;
  readonly userId: string;
  readonly status: string;
  readonly owedCents: number;
};

type Stored = {
  readonly state: TableState;
  readonly tableSessions: ReadonlyArray<StoredTableSession>;
  readonly pendingSit: PendingSit<SeatNumber> | null;
  readonly outbox: ReadonlyArray<OutboxItem>;
};

export function stored(): Promise<Stored> {
  return runInDurableObject(blackjackTable(), (_, state) => {
    const row = state.storage.sql
      .exec<{ record: string }>(
        `SELECT json_object('state', json(state), 'tableSessions', json(table_sessions),
           'pendingSit', json(pending_sit), 'outbox', json(outbox)) AS record
         FROM table_record`,
      )
      .one();
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the table's own row
    return JSON.parse(row.record) as Stored;
  });
}

export function alarmTime(): Promise<number | null> {
  return runInDurableObject(blackjackTable(), (_, state) =>
    state.storage.getAlarm(),
  );
}

export function runAlarm(): Promise<boolean> {
  return runDurableObjectAlarm(blackjackTable());
}

/** Has every page at the table count as heard from now. A ping's time is the real one, so it's the arrival that's moved. */
async function hearFromPages(): Promise<void> {
  await runInDurableObject(blackjackTable(), (_, state) => {
    for (const socket of state.getWebSockets()) {
      const kept = z.looseObject({}).parse(socket.deserializeAttachment());
      socket.serializeAttachment({ ...kept, openedAt: Date.now() });
    }
  });
}

/** Moves the clock to the table's next alarm, runs it with every page still pinging, and says how long that was. */
export async function runNextAlarm(): Promise<number> {
  const waitMs = Math.max(0, ((await alarmTime()) ?? 0) - Date.now());
  vi.advanceTimersByTime(waitMs);
  await hearFromPages();
  await runAlarm();
  return waitMs;
}

export function wallet(guest: Guest): Promise<PlayerWallet> {
  return openWallet(db, guest.id);
}

/** What the blackjack table has paid the player, oldest first. */
export async function payouts(
  guest: Guest,
): Promise<ReadonlyArray<{ kind: string; cents: number }>> {
  const { rows } = await db.query<{ kind: string; cents: number }>(
    `SELECT kind, balance_change_cents AS cents FROM ledger
     WHERE user_id = $1 AND table_code = $2
       AND kind IN ('earlyCashOut', 'cashOut')
     ORDER BY id`,
    [guest.id, LOBBY_BLACKJACK],
  );
  return rows;
}

/** Waits until Postgres has all the table owes it. */
export async function outboxSent(): Promise<void> {
  await waitFor(
    async () => {
      expect((await stored()).outbox).toEqual([]);
    },
    { timeout: OUTBOX_SENT_MS },
  );
}

export async function leave(
  player: TablePlayer,
  seat: SeatNumber,
): Promise<void> {
  player.act(seat, { type: "leave" });
  await player.until("seatLeft");
}

/** A guest who sat with one minimum bet and lost it. */
export async function brokeAtSeat(): Promise<{
  guest: Guest;
  player: TablePlayer;
}> {
  await stackTable(LOSING_SHOE);
  const guest = await createGuest();
  const { balanceCents } = await wallet(guest);
  await changeBalance(guest.id, 100 - balanceCents);
  const player = await join(guest.cookie);
  player.sit(3);
  await player.until("seatJoined");
  await player.nextWallet();
  player.act(3, { type: "bet", amountCents: 100 });
  await player.until("turnStarted");
  vi.advanceTimersByTime(DEAL_LANDED_MS);
  player.act(3, { type: "stand" });
  await player.until("roundEnded");
  await player.nextWallet();
  return { guest, player };
}

export async function openTableSession(
  guest: Guest,
): Promise<LedgerTableSession | null> {
  const { rows } = await db.query<LedgerTableSession>(
    `SELECT user_id AS "userId", table_code AS "tableId", id AS ref
     FROM table_sessions WHERE user_id = $1 AND closed_at IS NULL`,
    [guest.id],
  );
  return rows[0] ?? null;
}

export async function openTableSessionOf(
  guest: Guest,
): Promise<LedgerTableSession> {
  const tableSession = await openTableSession(guest);
  if (tableSession === null) {
    throw new Error("The player has no money at a table");
  }
  return tableSession;
}

export function postMarker(guest: Guest, key: string): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/wallet/markers`, {
    method: "POST",
    headers: { cookie: guest.cookie, origin: ORIGIN, "idempotency-key": key },
  });
}

/** Why the table refused the player, reading past its updates. */
export async function refusal(player: TablePlayer): Promise<string> {
  const message = await player.next();
  return message.kind === "rejected" ? message.reason : refusal(player);
}

/** Has the table's storage refuse every change, until `acceptStorage`. */
export async function refuseStorage(): Promise<void> {
  await runInDurableObject(blackjackTable(), (_, { storage }) => {
    storage.sql.exec(
      "CREATE TRIGGER full BEFORE UPDATE ON table_record BEGIN SELECT RAISE(ABORT, 'No room'); END",
    );
  });
}

export async function acceptStorage(): Promise<void> {
  await runInDurableObject(blackjackTable(), (_, { storage }) => {
    storage.sql.exec("DROP TRIGGER IF EXISTS full");
  });
}

/** Seats 3 and 5, released by the table's own alarm. */
export async function idleSeatsReleased() {
  const three = await seated(3);
  const five = await seated(5);
  await runNextAlarm();
  await Promise.all([
    three.player.until("seatReleased"),
    five.player.until("seatReleased"),
  ]);
  await outboxSent();
  return { three, five };
}

/** A guest who left seat 3 while Postgres refused to pay them, and takes it again now. */
export async function leftUnpaid(): Promise<Guest> {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const { guest, player } = await seated(3);
  await refuseLedger("TRUE");
  await leave(player, 3);
  await failures(log, 1);
  await acceptAll();
  return guest;
}

/**
 * Has a report that failed try again after `waitMs`, or at once. A fake clock
 * moved that far would also time out what the sit still has on its way to
 * Postgres, and `tellTables` would then wait on a fake timer for good, which
 * keeps the table from evicting.
 */
export function skipRetryWait(waitMs = 0): void {
  vi.spyOn(globalThis, "setTimeout").mockImplementation((run, ms) =>
    setRealTimeout(run, isRetryWait(ms) ? waitMs : ms),
  );
}

/** Whether it's a report's wait to try again, which a wallet's makes up to twice as long. */
export function isRetryWait(ms: number | undefined): boolean {
  return ms !== undefined && ms >= RETRY_MS && ms < 2 * RETRY_MS;
}
