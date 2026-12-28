import type { CardName, PlayerWallet } from "@aceface/engine";
import {
  blackjack,
  DEFAULT_TABLE_RULES,
  MARKER_CENTS,
} from "@aceface/engine/blackjack";
import type { SeatNumber, TableState } from "@aceface/engine/blackjack";
import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { DatabaseError } from "pg";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { z } from "zod";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";
import { SIT_ANSWER_MS } from "./hostedTable.ts";
import { payoutEntry } from "../ledgerEntries.ts";
import { buyIn, openWallet } from "../money.ts";
import type { LedgerSitting } from "../money.ts";
import { sendEntries } from "./outbox.ts";
import { MAX_UNSENT_ROUNDS } from "./outboxItems.ts";
import type { OutboxItem } from "./outboxItems.ts";
import { MAX_RETRY_MS, RETRY_MS } from "./retries.ts";
import { readNames } from "../accounts/playerNames.ts";
import { requestPool } from "../postgres.ts";
import { TableObject } from "./tableObject.ts";
import type { PendingSit } from "./tableStorage.ts";
import {
  createGuest,
  ORIGIN,
  saveGuest,
  stubTurnstile,
  updateUser,
} from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import {
  acceptAll,
  asOwner,
  changeBalance,
  refuseLedger,
  refuseRounds,
} from "../testing/ledger.ts";
import {
  failNextQuery,
  interceptQuery,
  stopPostgres,
  watchQueries,
} from "../testing/queries.ts";
import {
  crashWithPendingSit,
  joinTable,
  mainTable,
  restack,
  stackTable,
} from "../testing/seats.ts";
import type { TablePlayer } from "../testing/seats.ts";
import { waitFor } from "../testing/waitFor.ts";

const BET_CENTS = 1000;
const FULL_WALLET: PlayerWallet = {
  balanceCents: STARTING_GRANT_CENTS,
  debtCents: 0,
  isBankruptToday: false,
  tableId: null,
};
const EMPTY_WALLET: PlayerWallet = {
  balanceCents: 0,
  debtCents: 0,
  isBankruptToday: false,
  tableId: null,
};
/** All of the player's money is at the main table. */
const AT_TABLE_WALLET: PlayerWallet = { ...EMPTY_WALLET, tableId: "main" };
/** Longer than any deal takes to land, and shorter than a turn. */
const DEAL_LANDED_MS = 10_000;
/** Longer than any deal and the turn after it. */
const TURN_OVER_MS = 60_000;
const POLL_MS = 5;
/** Long enough for a full outbox, whose rounds go one by one, and shorter than Vitest's limit for a test. */
const OUTBOX_SENT_MS = 4000;

/** Still the real one in a test that fakes it. */
const setRealTimeout = globalThis.setTimeout;

// Seats 3 and 5 get 20 and 18. The dealer shows 6 with a 10 under it and busts on the 9.
const BOTH_WIN_SHOE: ReadonlyArray<CardName> = [
  "ST",
  "S9",
  "D6",
  "HT",
  "D9",
  "CT",
  "C9",
];
const HOLE_CARD = "CT";
// Seat 3 has a blackjack against the dealer's ace, with a 7 under it. Seat 5 has 18.
const EVEN_MONEY_SHOE: ReadonlyArray<CardName> = [
  "HA",
  "S9",
  "DA",
  "HK",
  "D9",
  "C7",
];
// Seats 3 and 5 get 11 and 18, and lose to the dealer's 19.
const BOTH_LOSE_SHOE: ReadonlyArray<CardName> = [
  "H5",
  "S9",
  "DT",
  "C6",
  "D9",
  "C9",
];
// Seat 3 gets 11, stands, and loses to the dealer's 9, 7 and 2.
const LOSING_SHOE: ReadonlyArray<CardName> = ["H5", "S9", "D6", "C7", "H2"];

// Seat 3 gets a pair of eights against the dealer's 6. Split, its hands start as 11 and 10.
const SPLIT_SHOE: ReadonlyArray<CardName> = [
  "S8",
  "D6",
  "H8",
  "CT",
  "C3",
  "D2",
];

const WALLET_READ = /FROM wallets/;
const NAMES_READ = /coalesce\("username"/;
const BUY_IN = /buy_in/;
const REFUND = /refund\(/;
const PAYOUT = /record_entries/;

const db = requestPool();

let players: Array<TablePlayer> = [];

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
      mainTable(),
      (_, state) => state.getWebSockets().length,
    );
    expect(open).toBe(0);
  });
  await acceptAll();
  await acceptStorage();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function join(cookie: string): Promise<TablePlayer> {
  const player = await joinTable(cookie);
  players.push(player);
  return player;
}

/** A new guest in a seat, with their join already read. */
async function seated(
  seat: SeatNumber,
): Promise<{ guest: Guest; player: TablePlayer }> {
  const guest = await createGuest();
  const player = await join(guest.cookie);
  player.sit(seat);
  await player.until("seatJoined");
  return { guest, player };
}

/** Seats 3 and 5 in a round, with seat 3 to act once the deal lands. */
async function dealtRound(shoeTop = BOTH_WIN_SHOE) {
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

type StoredSitting = {
  readonly ref: string;
  readonly userId: string;
  readonly status: string;
  readonly owedCents: number;
};

type Stored = {
  readonly state: TableState;
  readonly sittings: ReadonlyArray<StoredSitting>;
  readonly pendingSit: PendingSit<SeatNumber> | null;
  readonly outbox: ReadonlyArray<OutboxItem>;
};

function stored(): Promise<Stored> {
  return runInDurableObject(mainTable(), (_, state) => {
    const row = state.storage.sql
      .exec<{ record: string }>(
        `SELECT json_object('state', json(state), 'sittings', json(sittings),
           'pendingSit', json(pending_sit), 'outbox', json(outbox)) AS record
         FROM table_record`,
      )
      .one();
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the table's own row
    return JSON.parse(row.record) as Stored;
  });
}

function alarmTime(): Promise<number | null> {
  return runInDurableObject(mainTable(), (_, state) =>
    state.storage.getAlarm(),
  );
}

function runAlarm(): Promise<boolean> {
  return runDurableObjectAlarm(mainTable());
}

/** Moves the clock to the table's next alarm, runs it, and says how long that was. */
async function runNextAlarm(): Promise<number> {
  const waitMs = Math.max(0, ((await alarmTime()) ?? 0) - Date.now());
  vi.advanceTimersByTime(waitMs);
  await runAlarm();
  return waitMs;
}

/** Waits until a sit that didn't finish is settled. */
async function sitSettled(): Promise<void> {
  await waitFor(async () => {
    expect((await stored()).pendingSit).toBeNull();
  });
}

function wallet(guest: Guest): Promise<PlayerWallet> {
  return openWallet(db, guest.id);
}

/** What the main table has paid the player, oldest first. */
async function payouts(
  guest: Guest,
): Promise<ReadonlyArray<{ kind: string; cents: number }>> {
  const { rows } = await db.query<{ kind: string; cents: number }>(
    `SELECT kind, balance_change_cents AS cents FROM ledger
     WHERE user_id = $1 AND table_code = 'main'
       AND kind IN ('earlyCashOut', 'cashOut')
     ORDER BY id`,
    [guest.id],
  );
  return rows;
}

type Hold = {
  /** Keeps its caller waiting until the release. */
  readonly wait: () => Promise<void>;
  /** Waits until something is held. */
  readonly held: () => Promise<void>;
  readonly release: () => void;
};

async function poll(isReached: () => boolean): Promise<void> {
  while (!isReached()) {
    await new Promise((resolve) => {
      setRealTimeout(resolve, POLL_MS);
    });
  }
}

/** Each side polls, since workerd won't have the test and a table wait on one promise. */
function newHold(): Hold {
  let isHeld = false;
  let isReleased = false;
  return {
    wait: () => {
      isHeld = true;
      return poll(() => isReleased);
    },
    held: () => poll(() => isHeld),
    release: () => {
      isReleased = true;
    },
  };
}

/** Keeps the next query like this from Postgres until the release. */
function holdQuery(sql: RegExp, hold = newHold()): Hold {
  interceptQuery(sql, async (send) => {
    await hold.wait();
    return send();
  });
  return hold;
}

/** Has Postgres carry out the next query like this, and keeps its answer from the table until the release. */
function holdAnswer(sql: RegExp, hold = newHold()): Hold {
  interceptQuery(sql, async (send) => {
    const answer = await send();
    await hold.wait();
    return answer;
  });
  return hold;
}

/** Waits until Postgres has all the table owes it. */
async function outboxSent(): Promise<void> {
  await waitFor(
    async () => {
      expect((await stored()).outbox).toEqual([]);
    },
    { timeout: OUTBOX_SENT_MS },
  );
}

async function leave(player: TablePlayer, seat: SeatNumber): Promise<void> {
  player.act(seat, { type: "leave" });
  await player.until("seatLeft");
}

/** A guest who sat with one minimum bet and lost it. */
async function brokeAtSeat(): Promise<{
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
  await outboxSent();
  return { guest, player };
}

async function openSitting(guest: Guest): Promise<LedgerSitting | null> {
  const { rows } = await db.query<LedgerSitting>(
    `SELECT user_id AS "userId", table_code AS "tableId", ref
     FROM open_sittings WHERE user_id = $1`,
    [guest.id],
  );
  return rows[0] ?? null;
}

async function openSittingOf(guest: Guest): Promise<LedgerSitting> {
  const sitting = await openSitting(guest);
  if (sitting === null) {
    throw new Error("The player has no money at a table");
  }
  return sitting;
}

/** Bets all of a marker in seat 3 and loses it. */
async function loseMarker(player: TablePlayer): Promise<void> {
  await restack(LOSING_SHOE);
  player.act(3, { type: "bet", amountCents: MARKER_CENTS });
  await player.until("turnStarted");
  vi.advanceTimersByTime(DEAL_LANDED_MS);
  player.act(3, { type: "stand" });
  await player.until("roundEnded");
  await outboxSent();
}

function postMarker(guest: Guest, key: string): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/wallet/markers`, {
    method: "POST",
    headers: { cookie: guest.cookie, origin: ORIGIN, "idempotency-key": key },
  });
}

describe("sitting down", () => {
  test("puts the whole wallet in the seat", async () => {
    const guest = await createGuest();
    const player = await join(guest.cookie);

    player.sit(3);

    const { view } = await player.until("seatJoined");
    expect(view.seats[3]?.balanceCents).toBe(STARTING_GRANT_CENTS);
    expect(view.you?.seats.map(({ seat }) => seat)).toEqual([3]);
    expect(await wallet(guest)).toEqual(AT_TABLE_WALLET);
  });

  test("is refused in a taken seat", async () => {
    await seated(3);
    const late = await join((await createGuest()).cookie);

    late.sit(3);

    expect(await late.next()).toEqual({
      kind: "rejected",
      reason: "seatTaken",
    });
  });

  test("is refused under the minimum bet", async () => {
    const guest = await createGuest();
    const { balanceCents } = await wallet(guest);
    await changeBalance(guest.id, 1 - balanceCents);
    const player = await join(guest.cookie);

    player.sit(3);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "balanceTooLow",
    });
  });

  test("is refused as busy when Postgres can't open the wallet", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const guest = await createGuest();
    await wallet(guest);
    const player = await join(guest.cookie);
    await player.nextWallet();
    failNextQuery(WALLET_READ);

    player.sit(3);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "tableBusy",
    });
    expect(logged(log)).toMatchObject([{ log: "sitFailed", user: guest.id }]);
  });

  test("asks Postgres for nothing once the player has their seat", async () => {
    vi.spyOn(console, "info").mockReturnValue();
    const queries = watchQueries();
    const { player } = await seated(3);
    // What the table tells pages about the sit, some of it after the player has their seat.
    await player.nextWallet();
    await waitFor(() => {
      const sent = queries.sent();
      const afterSit = sent.slice(sent.findIndex((sql) => BUY_IN.test(sql)));
      expect(afterSit.join()).toMatch(NAMES_READ);
      expect(afterSit.join()).toContain("FROM table_visits");
    });
    const before = queries.sent();

    player.sit(5);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "seatLimit",
    });
    expect(queries.sent()).toEqual(before);
  });

  test("seats one of two players racing for a seat", async () => {
    const guests = [await createGuest(), await createGuest()];
    const racers = await Promise.all(guests.map(({ cookie }) => join(cookie)));

    for (const racer of racers) {
      racer.sit(3);
    }

    await waitFor(async () => {
      expect((await stored()).sittings).toHaveLength(1);
    });
    const wallets = await Promise.all(guests.map(wallet));
    expect(wallets).toContainEqual(FULL_WALLET);
    expect(wallets).toContainEqual(AT_TABLE_WALLET);
  });

  test("gives one player in two tabs one seat", async () => {
    const guest = await createGuest();
    const tabs = [await join(guest.cookie), await join(guest.cookie)] as const;

    tabs[0].sit(3);
    tabs[1].sit(5);

    await Promise.all(tabs.map((tab) => tab.next()));
    const { state, pendingSit } = await stored();
    expect(Object.values(state.seats)).toMatchObject([
      { balanceCents: STARTING_GRANT_CENTS },
    ]);
    expect(pendingSit).toBeNull();
  });

  test("lets the player's other tab see the seat and act in it", async () => {
    const { guest, player } = await seated(3);
    const tab = await join(guest.cookie);

    tab.act(3, { type: "bet", amountCents: BET_CENTS });

    const updates = [await player.until("betPlaced"), await tab.next()];
    for (const update of updates) {
      expect(update).toMatchObject({ view: { you: { seats: [{ seat: 3 }] } } });
    }
  });
});

function refuseNextJoin(): void {
  vi.spyOn(blackjack, "applyIntent").mockReturnValueOnce({
    kind: "rejected",
    reason: "seatTaken",
  });
}

function fakeTimeouts(): void {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout"],
    now: Date.now(),
  });
}

describe("a sit that doesn't finish", () => {
  test("leaves the wallet alone when it stopped before the buy-in", async () => {
    const guest = await createGuest();
    await wallet(guest);
    await crashWithPendingSit(guest.id);

    await runAlarm();
    await sitSettled();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({ pendingSit: null, sittings: [] });
  });

  test("keeps out a buy-in that arrives after the refund", async () => {
    const guest = await createGuest();
    await wallet(guest);
    const ref = await crashWithPendingSit(guest.id);
    await runAlarm();
    await sitSettled();

    await buyIn(db, { userId: guest.id, tableId: "main", ref });

    expect(await wallet(guest)).toEqual(FULL_WALLET);
  });

  test("gives the wallet back when it stopped after the buy-in", async () => {
    const guest = await createGuest();
    await wallet(guest);
    const ref = await crashWithPendingSit(guest.id);
    await buyIn(db, { userId: guest.id, tableId: "main", ref });

    await runAlarm();
    await sitSettled();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({ pendingSit: null, sittings: [] });
  });

  test("gives the wallet back when the game refuses the join", async () => {
    const guest = await createGuest();
    const player = await join(guest.cookie);
    vi.spyOn(blackjack, "applyIntent").mockReturnValueOnce({
      kind: "rejected",
      reason: "seatTaken",
    });

    player.sit(3);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "seatTaken",
    });
    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({ pendingSit: null, sittings: [] });
  });

  test("gives the wallet back when the join throws", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const guest = await createGuest();
    const player = await join(guest.cookie);
    vi.spyOn(blackjack, "applyIntent").mockImplementationOnce(() => {
      throw new Error("The join broke");
    });

    player.sit(3);

    expect(await player.next()).toMatchObject({ kind: "rejected" });
    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(log).toHaveBeenCalledOnce();
  });

  test("gives the wallet back later when the refund fails too", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const guest = await createGuest();
    const player = await join(guest.cookie);
    vi.spyOn(blackjack, "applyIntent").mockReturnValueOnce({
      kind: "rejected",
      reason: "seatTaken",
    });
    await refuseLedger("NEW.kind = 'refund'");
    player.sit(3);
    await player.next();
    await acceptAll();
    expect(await wallet(guest)).toEqual(AT_TABLE_WALLET);

    await runAlarm();
    await sitSettled();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({ pendingSit: null, sittings: [] });
  });

  test("is refunded after the same wait however often that fails", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const guest = await createGuest();
    await wallet(guest);
    await crashWithPendingSit(guest.id);
    await refuseLedger("NEW.kind = 'refund'");
    const waits: Array<number> = [];

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await runAlarm();
      waits.push(((await alarmTime()) ?? 0) - Date.now());
      await failures(log, attempt);
    }

    expect(waits).toEqual([RETRY_MS, RETRY_MS, RETRY_MS]);
  });

  test("is left alone by an alarm while its buy-in is on the way", async () => {
    const guest = await createGuest();
    const player = await join(guest.cookie);
    const hold = holdQuery(BUY_IN);
    player.sit(3);
    await hold.held();

    await runAlarm();
    hold.release();

    const { view } = await player.until("seatJoined");
    expect(view.seats[3]?.balanceCents).toBe(STARTING_GRANT_CENTS);
    expect(await wallet(guest)).toEqual(AT_TABLE_WALLET);
  });

  test("can be tried again", async () => {
    const guest = await createGuest();
    const player = await join(guest.cookie);
    vi.spyOn(blackjack, "applyIntent").mockReturnValueOnce({
      kind: "rejected",
      reason: "seatTaken",
    });
    player.sit(3);
    await player.next();

    player.sit(3);

    const { view } = await player.until("seatJoined");
    expect(view.seats[3]?.balanceCents).toBe(STARTING_GRANT_CENTS);
  });

  describe("while an answer from Postgres is held back", () => {
    let hold: Hold;
    let nextHold: Hold;

    beforeEach(() => {
      hold = newHold();
      nextHold = newHold();
    });

    afterEach(async () => {
      hold.release();
      nextHold.release();
      await sitSettled();
    });

    /** Runs out the table's wait for the answer that's held. */
    async function runOutAnswerLimit(): Promise<void> {
      await hold.held();
      await runInDurableObject(mainTable(), () => {
        vi.advanceTimersByTime(SIT_ANSWER_MS);
      });
    }

    test("gives the wallet back when the buy-in's answer never comes", async () => {
      fakeTimeouts();
      vi.spyOn(console, "error").mockReturnValue();
      const guest = await createGuest();
      const player = await join(guest.cookie);
      holdAnswer(BUY_IN, hold);
      player.sit(3);

      await runOutAnswerLimit();

      expect(await player.next()).toEqual({
        kind: "rejected",
        reason: "tableBusy",
      });
      expect(await wallet(guest)).toEqual(FULL_WALLET);
      expect(await stored()).toMatchObject({ pendingSit: null, sittings: [] });
    });

    test("lets someone else sit once a buy-in has hung", async () => {
      fakeTimeouts();
      vi.spyOn(console, "error").mockReturnValue();
      const guest = await createGuest();
      const player = await join(guest.cookie);
      const other = await join((await createGuest()).cookie);
      holdAnswer(BUY_IN, hold);
      player.sit(3);
      await runOutAnswerLimit();
      await player.next();

      other.sit(3);

      const { view } = await other.until("seatJoined");
      expect(view.you?.seats.map(({ seat }) => seat)).toEqual([3]);
    });

    test("is refunded by the alarm while an earlier refund hangs", async () => {
      const guest = await createGuest();
      const player = await join(guest.cookie);
      refuseNextJoin();
      holdQuery(REFUND, hold);
      player.sit(3);
      await hold.held();

      await runAlarm();
      await sitSettled();

      expect(await wallet(guest)).toEqual(FULL_WALLET);
      hold.release();
      await player.next();
      expect(await wallet(guest)).toEqual(FULL_WALLET);
    });

    test("doesn't cost the next player their refund when its own lands late", async () => {
      const guest = await createGuest();
      const next = await createGuest();
      const player = await join(guest.cookie);
      const nextPlayer = await join(next.cookie);
      holdQuery(REFUND, hold);
      refuseNextJoin();
      player.sit(3);
      await hold.held();
      await runAlarm();
      await sitSettled();
      refuseNextJoin();
      holdQuery(BUY_IN, nextHold);
      nextPlayer.sit(3);
      await nextHold.held();

      hold.release();
      await player.next();
      nextHold.release();

      expect(await nextPlayer.next()).toEqual({
        kind: "rejected",
        reason: "seatTaken",
      });
      expect(await wallet(next)).toEqual(FULL_WALLET);
    });

    test("keeps its refund's time when something else is stored", async () => {
      const five = await seated(5);
      const player = await join((await createGuest()).cookie);
      refuseNextJoin();
      holdQuery(REFUND, hold);
      player.sit(3);
      await hold.held();
      const refundAt = Date.now() + RETRY_MS;

      vi.advanceTimersByTime(1000);
      five.player.act(5, { type: "bet", amountCents: BET_CENTS });
      await five.player.until("turnStarted");

      expect(await alarmTime()).toBe(refundAt);
    });

    test("is answered when its refund never comes back", async () => {
      fakeTimeouts();
      vi.spyOn(console, "error").mockReturnValue();
      const player = await join((await createGuest()).cookie);
      refuseNextJoin();
      holdQuery(REFUND, hold);
      player.sit(3);

      await runOutAnswerLimit();

      expect(await player.next()).toEqual({
        kind: "rejected",
        reason: "tableBusy",
      });
    });
  });
});

describe("playing", () => {
  test("is refused at another player's seat", async () => {
    await seated(3);
    const { player } = await seated(5);

    player.act(3, { type: "leave" });

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "notSeated",
    });
  });

  test("tells only the player it refused", async () => {
    const { three, five } = await dealtRound();

    five.player.act(5, { type: "stand" });
    await five.player.next();
    three.player.act(3, { type: "stand" });

    expect(await three.player.next()).toMatchObject({ kind: "update" });
  });

  test("sends an update for an insurance answer, which has no event", async () => {
    await stackTable(EVEN_MONEY_SHOE);
    const three = await seated(3);
    const five = await seated(5);
    three.player.act(3, { type: "bet", amountCents: BET_CENTS });
    five.player.act(5, { type: "bet", amountCents: BET_CENTS });
    await five.player.until("insuranceOffered");
    vi.advanceTimersByTime(DEAL_LANDED_MS);

    five.player.act(5, { type: "insurance", take: false });

    expect(await five.player.next()).toMatchObject({
      kind: "update",
      events: [],
      view: { you: { seats: [{ seat: 5, actions: ["leave"] }] } },
    });
  });

  test("sends each snapshot and update with the table's time", async () => {
    const { player } = await seated(3);
    vi.advanceTimersByTime(1000);
    const sentAt = Date.now();
    const tab = await join((await createGuest()).cookie);

    await leave(player, 3);

    const [snapshot] = tab.received;
    expect(JSON.parse(snapshot ?? "")).toMatchObject({ sentAt });
    expect(await tab.until("seatLeft")).toMatchObject({ sentAt });
  });

  test("goes on after the table wakes", async () => {
    const { three } = await dealtRound();
    await evictDurableObject(mainTable());

    three.player.act(3, { type: "stand" });

    expect((await three.player.until("handStood")).view.round).not.toBeNull();
  });

  test("has stored every change it has sent", async () => {
    const { player } = await seated(3);

    player.act(3, { type: "bet", amountCents: BET_CENTS });

    const { view } = await player.next().then((message) => {
      if (message.kind !== "update") {
        throw new Error(`Expected an update, not a ${message.kind}`);
      }
      return message;
    });
    expect((await stored()).state.seq).toBe(view.seq);
  });

  test("never sends a card before it's dealt face up", async () => {
    const spectator = await join((await createGuest()).cookie);
    const { three, five } = await dealtRound();
    three.player.act(3, { type: "stand" });
    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    const everyone = [spectator, three.player, five.player];
    await Promise.all(everyone.map((player) => player.until("roundEnded")));

    // One deck, so a card's name can't stand for another copy of it.
    for (const { received } of everyone) {
      const reveal = received.findIndex((message) =>
        message.includes('"type":"holeCardRevealed"'),
      );
      const beforeReveal = received.slice(0, reveal);
      expect(cardsIn(beforeReveal)).toEqual(
        new Set(BOTH_WIN_SHOE.slice(0, 6).filter((card) => card !== HOLE_CARD)),
      );
      expect(cardsIn(received)).toEqual(new Set(BOTH_WIN_SHOE));
    }
  });
});

/** Seat 5 is taken while a viewer has a view that throws. The newest socket is told first, so the viewer connects after seat 3. */
async function failedUpdate() {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const { player } = await seated(3);
  const guest = await createGuest();
  const viewer = await join(guest.cookie);
  // Workerd holds a close event back for ten seconds from a client that has sent nothing.
  // https://github.com/cloudflare/workerd/issues/7566
  viewer.socket.send("ping");
  const other = await join((await createGuest()).cookie);
  const viewFor = blackjack.viewFor;
  vi.spyOn(blackjack, "viewFor").mockImplementation((state, seats) => {
    if (seats.length === 0) {
      throw new Error("The view broke");
    }
    return viewFor(state, seats);
  });
  other.sit(5);
  return { log, guest, viewer, player };
}

describe("an update one socket can't be sent", () => {
  test("still reaches the players", async () => {
    const { player } = await failedUpdate();

    const { view } = await player.until("seatJoined");

    expect(view.seats[5]).toBeDefined();
  });

  test("is followed by the names", async () => {
    const { player } = await failedUpdate();
    await player.until("seatJoined");

    const names = await player.nextNames();

    expect(names.map(({ seat }) => seat)).toEqual([3, 5]);
  });

  test("closes that socket", async () => {
    const { viewer } = await failedUpdate();

    expect(await viewer.socket.closed).toEqual({ code: 1011 });
  });

  test("is logged with whose it was", async () => {
    const { log, guest, player } = await failedUpdate();

    await player.until("seatJoined");

    expect(logged(log)).toEqual([
      {
        log: "updateUnsent",
        table: "main",
        user: guest.id,
        error: expect.stringContaining("The view broke"),
      },
    ]);
  });
});

/** Why the table refused the player, reading past its updates. */
async function refusal(player: TablePlayer): Promise<string> {
  const message = await player.next();
  return message.kind === "rejected" ? message.reason : refusal(player);
}

/** Seat 3 alone in a round, to act once the deal has landed. */
async function dealtAlone(shoeTop: ReadonlyArray<CardName>) {
  await stackTable(shoeTop);
  const { guest, player } = await seated(3);
  player.act(3, { type: "bet", amountCents: BET_CENTS });
  await player.until("turnStarted");
  vi.advanceTimersByTime(DEAL_LANDED_MS);
  return { guest, player };
}

async function cardsInHands(): Promise<ReadonlyArray<number>> {
  const { round } = (await stored()).state;
  return round?.hands.map(({ cards }) => cards.length) ?? [];
}

describe("an action that arrives late", () => {
  test("doesn't hit the next split hand after a turn runs out", async () => {
    const { player } = await dealtAlone(SPLIT_SHOE);
    player.act(3, { type: "split" });
    await player.until("turnStarted");
    const firstHandSeq = player.seq();
    vi.advanceTimersByTime(TURN_OVER_MS);
    await runAlarm();
    await player.until("turnStarted");

    player.act(3, { type: "hit" }, firstHandSeq);

    expect(await refusal(player)).toBe("tooLate");
    expect(await cardsInHands()).toEqual([2, 2]);
  });

  test("doesn't hit again from the socket a player lost", async () => {
    const { guest, player: lost } = await dealtAlone(LOSING_SHOE);
    const back = await join(guest.cookie);
    back.act(3, { type: "hit" });
    await back.until("turnStarted");

    lost.act(3, { type: "hit" });

    expect(await refusal(lost)).toBe("tooLate");
    expect(await cardsInHands()).toEqual([3]);
  });

  test("doesn't bet in a later round", async () => {
    await stackTable(LOSING_SHOE);
    const { player } = await seated(3);
    const firstWindowSeq = player.seq();
    player.act(3, { type: "bet", amountCents: BET_CENTS });
    await player.until("turnStarted");
    vi.advanceTimersByTime(DEAL_LANDED_MS);
    player.act(3, { type: "stand" });
    await player.until("roundEnded");

    player.act(3, { type: "bet", amountCents: BET_CENTS }, firstWindowSeq);

    expect(await refusal(player)).toBe("tooLate");
  });

  test("still bets after others have in the same window", async () => {
    const { player } = await seated(3);
    const seq = player.seq();
    const five = await seated(5);
    await seated(7);
    five.player.act(5, { type: "bet", amountCents: BET_CENTS });
    await five.player.until("betPlaced");

    player.act(3, { type: "bet", amountCents: 2 * BET_CENTS }, seq);

    await player.until("betPlaced");
    const { view } = await player.until("betPlaced");
    expect(view.seats[3]?.betCents).toBe(2 * BET_CENTS);
  });

  test("still leaves in the middle of a later round", async () => {
    await stackTable(LOSING_SHOE);
    const { player } = await seated(3);
    const seq = player.seq();
    player.act(3, { type: "bet", amountCents: BET_CENTS });
    await player.until("turnStarted");

    player.act(3, { type: "leave" }, seq);

    expect((await player.until("seatLeft")).view.seats).toEqual({});
  });

  test("doesn't leave a seat taken since", async () => {
    const { guest, player } = await seated(3);
    const lost = await join(guest.cookie);
    await leave(player, 3);
    player.sit(3);
    await player.until("seatJoined");

    lost.act(3, { type: "leave" });

    expect(await refusal(lost)).toBe("tooLate");
    expect((await stored()).state.seats[3]).toBeDefined();
  });

  test("doesn't bet for a player who has left and sat again", async () => {
    const { guest, player } = await seated(3);
    const lost = await join(guest.cookie);
    await leave(player, 3);
    player.sit(3);
    await player.until("seatJoined");

    lost.act(3, { type: "bet", amountCents: BET_CENTS });

    expect(await refusal(lost)).toBe("tooLate");
  });
});

describe("a sit that arrives late", () => {
  test("doesn't seat a player who has left since", async () => {
    const guest = await createGuest();
    const [lost, back] = [await join(guest.cookie), await join(guest.cookie)];
    back.sit(3);
    await back.until("seatJoined");
    await leave(back, 3);
    await outboxSent();

    lost.sit(5);

    expect(await refusal(lost)).toBe("tooLate");
    expect(await wallet(guest)).toEqual(FULL_WALLET);
  });

  test("is still late once the table has slept", async () => {
    const guest = await createGuest();
    const [lost, back] = [await join(guest.cookie), await join(guest.cookie)];
    back.sit(3);
    await back.until("seatJoined");
    await leave(back, 3);
    await outboxSent();
    await evictDurableObject(mainTable());

    lost.sit(5);

    expect(await refusal(lost)).toBe("tooLate");
  });

  test("doesn't seat a player the table has released since", async () => {
    const guest = await createGuest();
    const [lost, back] = [await join(guest.cookie), await join(guest.cookie)];
    back.sit(3);
    await back.until("seatJoined");
    await runNextAlarm();
    await back.until("seatReleased");
    await outboxSent();

    lost.sit(3);

    expect(await refusal(lost)).toBe("tooLate");
  });

  test("doesn't seat a player who sat and left while Postgres answered", async () => {
    const guest = await createGuest();
    await wallet(guest);
    const [lost, back] = [await join(guest.cookie), await join(guest.cookie)];
    await Promise.all([lost.nextWallet(), back.nextWallet()]);
    const answer = holdQuery(WALLET_READ);
    lost.sit(5);
    await answer.held();
    back.sit(3);
    await back.until("seatJoined");
    await leave(back, 3);
    await outboxSent();

    answer.release();

    expect(await refusal(lost)).toBe("tooLate");
    expect(await wallet(guest)).toEqual(FULL_WALLET);
  });

  test("still seats a player when only others have come and gone", async () => {
    const player = await join((await createGuest()).cookie);
    const seq = player.seq();
    const other = await seated(3);
    await leave(other.player, 3);

    player.sit(3, seq);

    await player.until("seatLeft");
    const { view } = await player.until("seatJoined");
    expect(view.you?.seats).toMatchObject([{ seat: 3 }]);
  });
});

describe("a message from a view the table hasn't reached", () => {
  test("is ignored as invalid", async () => {
    const log = vi.spyOn(console, "info").mockReturnValue();
    const { guest, player } = await seated(3);
    const before = await stored();

    player.act(3, { type: "leave" }, player.seq() + 1);

    await waitFor(() => {
      expect(logged(log)).toContainEqual({
        log: "invalidMessage",
        table: "main",
        user: guest.id,
      });
    });
    expect(await stored()).toEqual(before);
  });
});

function cardsIn(messages: ReadonlyArray<string>): Set<string> {
  return new Set(
    messages
      .flatMap((message) => [...message.matchAll(/"([HSCD][2-9TJQKA])"/g)])
      .map(([, card]) => card ?? ""),
  );
}

/** Has the table's storage refuse every change, until `acceptStorage`. */
async function refuseStorage(): Promise<void> {
  await runInDurableObject(mainTable(), (_, { storage }) => {
    storage.sql.exec(
      "CREATE TRIGGER full BEFORE UPDATE ON table_record BEGIN SELECT RAISE(ABORT, 'No room'); END",
    );
  });
}

async function acceptStorage(): Promise<void> {
  await runInDurableObject(mainTable(), (_, { storage }) => {
    storage.sql.exec("DROP TRIGGER IF EXISTS full");
  });
}

/** Seat 3's bet at a table whose storage refuses it. */
async function failedBet() {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const { guest, player } = await seated(3);
  const before = await stored();
  await refuseStorage();
  player.act(3, { type: "bet", amountCents: BET_CENTS });
  const reply = await player.next();
  await acceptStorage();
  return { log, guest, player, before, reply };
}

describe("an action that can't be stored", () => {
  test("is refused as busy", async () => {
    const { reply } = await failedBet();

    expect(reply).toEqual({ kind: "rejected", reason: "tableBusy" });
  });

  test("is logged with whose it was", async () => {
    const { log, guest } = await failedBet();

    expect(logged(log)).toEqual([
      expect.objectContaining({
        log: "actionFailed",
        user: guest.id,
        seat: 3,
        action: "bet",
      }),
    ]);
  });

  test("leaves the table as it was", async () => {
    const { player, before } = await failedBet();

    expect(await stored()).toEqual(before);
    player.act(3, { type: "bet", amountCents: BET_CENTS });
    const { view } = await player.until("betPlaced");
    expect(view.seats[3]?.balanceCents).toBe(STARTING_GRANT_CENTS - BET_CENTS);
  });
});

/** Starts the table again as it is once an alarm's retries have run out. */
async function restartWithoutAlarm(): Promise<void> {
  await runInDurableObject(mainTable(), (_, { storage }) =>
    storage.deleteAlarm(),
  );
  await evictDurableObject(mainTable());
  await join((await createGuest()).cookie);
}

describe("a table stored with other time limits", () => {
  const OLD_LIMITS = {
    bettingWindowMs: 15_000,
    insuranceWindowMs: 10_000,
    turnTimeoutMs: 20_000,
  };

  async function restartWithOldLimits(): Promise<void> {
    await runInDurableObject(mainTable(), (_, { storage }) => {
      storage.sql.exec(
        `UPDATE table_record
         SET state = json_patch(state, json_object('rules', json(?)))`,
        JSON.stringify(OLD_LIMITS),
      );
    });
    await evictDurableObject(mainTable());
  }

  test("plays by its config's limits and its own other rules", async () => {
    const { state } = await stored();
    await restartWithOldLimits();

    const { player } = await seated(3);
    player.act(3, { type: "bet", amountCents: BET_CENTS });
    const { view } = await player.until("turnStarted");

    const { bettingWindowMs, insuranceWindowMs, turnTimeoutMs } =
      DEFAULT_TABLE_RULES;
    expect(state.rules.deckCount).not.toBe(DEFAULT_TABLE_RULES.deckCount);
    expect(view.rules).toEqual({
      ...state.rules,
      bettingWindowMs,
      insuranceWindowMs,
      turnTimeoutMs,
    });
  });

  test("keeps a deadline already set", async () => {
    await dealtRound();
    const { state } = await stored();
    await restartWithOldLimits();

    await join((await createGuest()).cookie);

    expect((await stored()).state.nextDeadline).toEqual(state.nextDeadline);
    expect(await alarmTime()).toBe(state.nextDeadline?.at);
  });
});

describe("a table that starts with no alarm", () => {
  test("sets one for the game's deadline", async () => {
    await dealtRound();
    const { state } = await stored();

    await restartWithoutAlarm();

    expect(await alarmTime()).toBe(state.nextDeadline?.at);
  });

  test("sets one for money Postgres doesn't have", async () => {
    const guest = await leftUnpaid();
    const { state, outbox } = await stored();

    await restartWithoutAlarm();

    expect(state.nextDeadline).toBeNull();
    expect(await alarmTime()).toBe(outbox[0]?.dueAt);
    await runNextAlarm();
    await outboxSent();
    expect(await wallet(guest)).toEqual(FULL_WALLET);
  });

  test("sets none when nothing is due", async () => {
    await restartWithoutAlarm();

    expect(await alarmTime()).toBeNull();
  });

  test("changes nothing when an extra alarm runs", async () => {
    await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);
    await restartWithoutAlarm();
    await runAlarm();
    const before = await stored();
    const next = await alarmTime();

    await runAlarm();

    expect(await stored()).toEqual(before);
    expect(await alarmTime()).toBe(next);
  });

  test("still opens when its alarm can't be read", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const getAlarm = await runInDurableObject(mainTable(), (_, { storage }) =>
      vi
        .spyOn(Object.getPrototypeOf(storage), "getAlarm")
        .mockRejectedValueOnce(new Error("No alarm to read")),
    );

    await restartWithoutAlarm();

    expect(getAlarm).toHaveBeenCalled();
    expect(logged(log)).toMatchObject([{ log: "alarmNotRestored" }]);
  });
});

describe("a table that starts with its alarm set", () => {
  test("leaves it alone", async () => {
    await dealtRound();
    const dueAt = Date.now() + 1;
    await runInDurableObject(mainTable(), (_, { storage }) =>
      storage.setAlarm(dueAt),
    );
    await evictDurableObject(mainTable());

    await join((await createGuest()).cookie);

    expect(await alarmTime()).toBe(dueAt);
  });

  test("runs it once when it's what woke the table", async () => {
    const { three } = await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);
    await evictDurableObject(mainTable());

    await runAlarm();

    const { events } = await three.player.until("handStood");
    expect(events.filter(({ type }) => type === "handStood")).toHaveLength(1);
    expect(await alarmTime()).toBe((await stored()).state.nextDeadline?.at);
  });
});

describe("the table's alarm", () => {
  test("is set for the game's deadline", async () => {
    await dealtRound();

    const { state } = await stored();
    expect(await alarmTime()).toBe(state.nextDeadline?.at);
  });

  test("stands a turn that runs out", async () => {
    const { three } = await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);

    await runAlarm();

    const { events } = await three.player.until("handStood");
    expect(events).toContainEqual(
      expect.objectContaining({ type: "handStood", seat: 3 }),
    );
  });

  test("changes nothing before the deadline", async () => {
    await dealtRound();
    const before = await stored();

    await runAlarm();

    expect(await stored()).toEqual(before);
    expect(await alarmTime()).toBe(before.state.nextDeadline?.at);
  });

  test("comes back after it fails", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { three } = await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);
    vi.spyOn(blackjack, "applyIntent").mockImplementationOnce(() => {
      throw new Error("The timer broke");
    });

    await runAlarm();
    expect(await alarmTime()).toBe(Date.now() + RETRY_MS);
    await runAlarm();

    expect(await three.player.until("handStood")).toBeDefined();
  });

  test("waits when its timer changes nothing", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);
    vi.spyOn(blackjack, "applyIntent").mockImplementationOnce((state) => ({
      kind: "applied",
      state: { ...state },
      events: [],
    }));

    await runAlarm();

    expect(await alarmTime()).toBe(Date.now() + RETRY_MS);
    expect(logged(log)).toMatchObject([{ log: "timerFailed" }]);
  });
});

/** Every payout from here on, each with the next one's hold in place before its own wait. */
function holdPayouts(hold: Hold): void {
  interceptQuery(PAYOUT, async (send) => {
    holdPayouts(hold);
    await hold.wait();
    return send();
  });
}

describe("a Postgres that doesn't answer", () => {
  let hold: Hold;

  beforeEach(() => {
    hold = newHold();
    holdPayouts(hold);
  });

  afterEach(async () => {
    hold.release();
    await outboxSent();
  });

  test("doesn't hold up a turn", async () => {
    const { three, five } = await dealtRound();
    await leave(three.player, 3);
    const { state } = await stored();
    // The retry, which asks Postgres again and gets no answer either.
    await runNextAlarm();
    expect(await alarmTime()).toBeLessThanOrEqual(state.nextDeadline?.at ?? 0);

    while ((await stored()).state.round !== null) {
      await runNextAlarm();
    }

    const { events } = await five.player.until("roundEnded");
    expect(events.map(({ type }) => type)).toContain("handStood");
  });

  test("doesn't hold up the release of idle seats", async () => {
    const three = await seated(3);
    const five = await seated(5);
    const releaseAt = (await stored()).state.nextDeadline?.at;
    await leave(three.player, 3);

    // Its retries come first, further and further apart.
    while ((await stored()).state.nextDeadline !== null) {
      await runNextAlarm();
    }

    expect(Date.now()).toBe(releaseAt);
    await five.player.until("seatReleased");
    hold.release();
    await outboxSent();
    expect(await wallet(three.guest)).toEqual(FULL_WALLET);
    expect(await wallet(five.guest)).toEqual(FULL_WALLET);
  });

  test("leaves the retry stored while the table waits", async () => {
    const { player } = await seated(3);
    await leave(player, 3);

    await runNextAlarm();

    expect(await alarmTime()).toBe(Date.now() + 2 * RETRY_MS);
    expect((await stored()).outbox).toHaveLength(1);
  });
});

/** Seat 3, released while seat 5 plays on. */
async function releasedForMissedBets() {
  const three = await seated(3);
  const five = await seated(5);
  for (let missed = 0; missed < 3; missed += 1) {
    five.player.act(5, { type: "bet", amountCents: BET_CENTS });
    await five.player.until("betPlaced");
    await outboxSent();
    do {
      await runNextAlarm();
    } while ((await stored()).state.round !== null);
    await five.player.until("roundEnded");
  }
  await outboxSent();
  return { three, five };
}

describe("a player who misses three bets", () => {
  test("is released with their money", async () => {
    const { three, five } = await releasedForMissedBets();

    expect(await payouts(three.guest)).toEqual([
      { kind: "cashOut", cents: STARTING_GRANT_CENTS },
    ]);
    expect((await stored()).sittings).toMatchObject([
      { userId: five.guest.id },
    ]);
  });
});

/** Seats 3 and 5, released by the table's own alarm. */
async function idleSeatsReleased() {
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

describe("a table where nobody bets", () => {
  test("pays every player it releases", async () => {
    const { three, five } = await idleSeatsReleased();

    expect(await wallet(three.guest)).toEqual(FULL_WALLET);
    expect(await wallet(five.guest)).toEqual(FULL_WALLET);
  });

  test("keeps nothing of theirs", async () => {
    const { three, five } = await idleSeatsReleased();

    const { state, sittings, outbox } = await stored();
    expect({ seats: state.seats, sittings, outbox }).toEqual({
      seats: {},
      sittings: [],
      outbox: [],
    });
    for (const { guest } of [three, five]) {
      expect(await openSitting(guest)).toBeNull();
    }
    expect(await alarmTime()).toBeNull();
  });

  test("lets them all sit again", async () => {
    const { three, five } = await idleSeatsReleased();

    three.player.sit(3);
    await three.player.until("seatJoined");
    five.player.sit(5);
    await waitFor(async () => {
      expect((await stored()).sittings).toHaveLength(2);
    });

    expect((await stored()).state.seats).toMatchObject({
      3: { balanceCents: STARTING_GRANT_CENTS },
      5: { balanceCents: STARTING_GRANT_CENTS },
    });
  });
});

describe("leaving mid-round", () => {
  test("keeps the player from sitting until the round ends", async () => {
    const { three } = await dealtRound();
    three.player.act(3, { type: "leave" });
    await three.player.until("seatLeft");

    three.player.sit(1);

    expect(await three.player.next()).toEqual({
      kind: "rejected",
      reason: "handUnsettled",
    });
  });

  test("pays the seat at once and the hand once the round ends", async () => {
    const { three, five } = await dealtRound();

    await leave(three.player, 3);
    await outboxSent();
    const early = await wallet(three.guest);
    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    await five.player.until("roundEnded");
    await outboxSent();

    expect(early.balanceCents).toBe(STARTING_GRANT_CENTS - BET_CENTS);
    expect(await payouts(three.guest)).toEqual([
      { kind: "earlyCashOut", cents: STARTING_GRANT_CENTS - BET_CENTS },
      { kind: "cashOut", cents: 2 * BET_CENTS },
    ]);
  });

  test("closes the sitting of a player whose hand loses", async () => {
    const { three, five } = await dealtRound(BOTH_LOSE_SHOE);
    await leave(three.player, 3);

    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    await five.player.until("roundEnded");
    await outboxSent();

    expect((await payouts(three.guest)).at(-1)).toEqual({
      kind: "cashOut",
      cents: 0,
    });
    expect(await openSitting(three.guest)).toBeNull();
  });

  test("pays the hand to who left it, not to who left the seat later", async () => {
    const { three, five } = await dealtRound();
    await leave(three.player, 3);
    const next = await seated(3);
    await leave(next.player, 3);

    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    await five.player.until("roundEnded");
    await outboxSent();

    expect((await wallet(three.guest)).balanceCents).toBe(
      STARTING_GRANT_CENTS + BET_CENTS,
    );
    expect(await payouts(next.guest)).toEqual([
      { kind: "cashOut", cents: STARTING_GRANT_CENTS },
    ]);
  });

  test("doesn't hold back a player with no hand in the round", async () => {
    const { three } = await dealtRound();
    await leave(three.player, 3);
    const next = await seated(3);
    await leave(next.player, 3);

    next.player.sit(1);

    const { view } = await next.player.until("seatJoined");
    expect(view.seats[1]?.balanceCents).toBe(STARTING_GRANT_CENTS);
  });

  test("owes nothing more for even money already paid", async () => {
    await stackTable(EVEN_MONEY_SHOE);
    const three = await seated(3);
    const five = await seated(5);
    three.player.act(3, { type: "bet", amountCents: BET_CENTS });
    five.player.act(5, { type: "bet", amountCents: BET_CENTS });
    await three.player.until("insuranceOffered");
    vi.advanceTimersByTime(DEAL_LANDED_MS);
    three.player.act(3, { type: "evenMoney", take: true });
    await leave(three.player, 3);

    await leave(five.player, 5);
    await outboxSent();

    expect(await payouts(three.guest)).toEqual([
      { kind: "earlyCashOut", cents: STARTING_GRANT_CENTS + BET_CENTS },
      { kind: "cashOut", cents: 0 },
    ]);
  });

  test("pays once when the round plays out with the leave", async () => {
    const { three, five } = await dealtRound();
    await leave(three.player, 3);

    await leave(five.player, 5);
    await outboxSent();

    expect(await payouts(five.guest)).toEqual([
      { kind: "cashOut", cents: STARTING_GRANT_CENTS + BET_CENTS },
    ]);
  });

  test("doesn't make the player broke", async () => {
    const { three } = await dealtRound();
    three.player.act(3, { type: "leave" });
    await three.player.until("seatLeft");

    const response = await postMarker(three.guest, crypto.randomUUID());

    expect(await response.json()).toEqual({ error: "notBroke" });
  });
});

describe("a marker at a seat", () => {
  test("goes to the seat, with the debt in the wallet", async () => {
    const { guest, player } = await brokeAtSeat();

    const response = await postMarker(guest, crypto.randomUUID());

    const { view } = await player.until("seatCredited");
    expect(view.seats[3]?.balanceCents).toBe(MARKER_CENTS);
    expect(await response.json()).toEqual({ applied: true });
    expect(await wallet(guest)).toEqual({
      ...AT_TABLE_WALLET,
      debtCents: MARKER_CENTS,
    });
  });

  test("is lent once for a request and its retry", async () => {
    const { guest } = await brokeAtSeat();
    const key = crypto.randomUUID();
    await postMarker(guest, key);

    const retry = await postMarker(guest, key);

    expect(await retry.json()).toEqual({ applied: false });
    expect(await wallet(guest)).toEqual({
      ...AT_TABLE_WALLET,
      debtCents: MARKER_CENTS,
    });
    expect((await stored()).state.seats[3]?.balanceCents).toBe(MARKER_CENTS);
  });

  test("is lent once for a request and a retry that overtakes it", async () => {
    const { guest } = await brokeAtSeat();
    const key = crypto.randomUUID();

    const answers = await Promise.all(
      [key, key].map(async (sent) => (await postMarker(guest, sent)).json()),
    );

    expect(answers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ applied: true }),
        expect.objectContaining({ applied: false }),
      ]),
    );
    expect((await stored()).state.seats[3]?.balanceCents).toBe(MARKER_CENTS);
  });

  test("asks Postgres once before it asks the table", async () => {
    const { guest } = await brokeAtSeat();
    const table = vi.spyOn(TableObject.prototype, "takeMarker");
    // Ends what the table still tells pages about the round.
    await evictDurableObject(mainTable());
    const queries = watchQueries();

    await postMarker(guest, crypto.randomUUID());

    expect(queries.countBefore(table)).toBe(1);
  });

  test("reaches the player before Postgres has its debt", async () => {
    const { guest, player } = await brokeAtSeat();
    const debt = holdQuery(PAYOUT);

    const response = postMarker(guest, crypto.randomUUID());
    await player.until("seatCredited");

    expect((await wallet(guest)).debtCents).toBe(0);
    debt.release();
    await response;
  });

  test("isn't lent again by a request the table hears late", async () => {
    const { guest, player } = await brokeAtSeat();
    const key = crypto.randomUUID();
    const sitting = await openSittingOf(guest);
    await postMarker(guest, key);
    await loseMarker(player);

    const late = await mainTable().takeMarker(sitting, key);

    expect(late).toEqual({ ok: true, applied: false });
    expect((await stored()).state.seats[3]?.balanceCents).toBe(0);
  });

  test("isn't lent again once the player has left and sat again", async () => {
    const { guest, player } = await brokeAtSeat();
    const key = crypto.randomUUID();
    const sitting = await openSittingOf(guest);
    await postMarker(guest, key);
    await loseMarker(player);
    await leave(player, 3);
    await outboxSent();
    await postMarker(guest, crypto.randomUUID());
    player.sit(3);
    await player.until("seatJoined");
    await loseMarker(player);

    const late = await mainTable().takeMarker(sitting, key);

    expect(late).toEqual({ ok: false, reason: "notBroke" });
    expect((await stored()).state.seats[3]?.balanceCents).toBe(0);
  });

  test("is refused while the seat has chips", async () => {
    const { guest } = await seated(3);

    const response = await postMarker(guest, crypto.randomUUID());

    expect(response.status).toBe(409);
  });

  test("still becomes a debt when Postgres fails at first", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { guest } = await brokeAtSeat();
    await refuseLedger("TRUE");
    await mainTable().takeMarker(
      await openSittingOf(guest),
      crypto.randomUUID(),
    );
    await acceptAll();
    expect((await wallet(guest)).debtCents).toBe(0);

    await runNextAlarm();
    await outboxSent();

    expect((await wallet(guest)).debtCents).toBe(MARKER_CENTS);
    expect((await stored()).outbox).toEqual([]);
  });
});

describe("leaving between rounds", () => {
  test("moves the seat's money to the wallet", async () => {
    const { guest, player } = await seated(3);

    await leave(player, 3);
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect((await stored()).sittings).toEqual([]);
  });

  test("works for a player who closes the tab right after", async () => {
    const { guest, player } = await seated(3);

    player.act(3, { type: "leave" });
    player.socket.close();

    await waitFor(async () => {
      expect(await wallet(guest)).toEqual(FULL_WALLET);
    });
  });

  test("lets the player sit again at once", async () => {
    const { player } = await seated(3);
    await leave(player, 3);

    player.sit(5);

    const { view } = await player.until("seatJoined");
    expect(view.seats[5]?.balanceCents).toBe(STARTING_GRANT_CENTS);
  });

  test("keeps the player out while Postgres won't take their money", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { player } = await seated(3);
    await refuseLedger("NEW.kind = 'cashOut'");
    await leave(player, 3);

    player.sit(5);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "tableBusy",
    });
  });
});

/** A guest who left seat 3 while Postgres refused to pay them, and takes it again now. */
async function leftUnpaid(): Promise<Guest> {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const { guest, player } = await seated(3);
  await refuseLedger("TRUE");
  await leave(player, 3);
  await failures(log, 1);
  await acceptAll();
  return guest;
}

/** Seat 3 has left a hand that seat 5's turn keeps in the round. */
async function leftMidHand(shoeTop?: ReadonlyArray<CardName>) {
  const { three, five } = await dealtRound(shoeTop);
  await leave(three.player, 3);
  await outboxSent();
  return { three, five };
}

describe("a player's wallet", () => {
  test("is reported to a page that connects", async () => {
    const guest = await createGuest();
    await wallet(guest);

    const player = await join(guest.cookie);

    expect(await player.nextWallet()).toEqual(FULL_WALLET);
  });

  test("is reported once it's at the seat", async () => {
    const { player } = await seated(3);

    expect(await player.nextWallet()).toEqual(AT_TABLE_WALLET);
  });

  test("is reported to all the player's tabs", async () => {
    const { guest, player } = await seated(3);
    const tab = await join(guest.cookie);
    await tab.nextWallet();

    await leave(player, 3);

    expect(await tab.nextWallet()).toEqual(FULL_WALLET);
  });

  test("is told to nobody else", async () => {
    const { player } = await seated(3);
    const other = await join((await createGuest()).cookie);

    await leave(player, 3);
    await player.nextWallet();
    await other.until("seatLeft");
    await other.nextNames();
    other.socket.send("ping");

    expect(await other.socket.next()).toBe("pong");
  });

  test("goes out after the seat is empty, with the money back", async () => {
    const { player } = await seated(3);
    await player.nextWallet();

    player.act(3, { type: "leave" });
    const { view } = await player.until("seatLeft");

    expect(view.you).toBeNull();
    expect(await player.nextWallet()).toEqual(FULL_WALLET);
  });

  test("is reported after leaving with nothing", async () => {
    const { player } = await brokeAtSeat();

    await leave(player, 3);

    expect(await player.nextWallet()).toEqual(EMPTY_WALLET);
  });

  test("is reported to every player an idle table releases", async () => {
    const { three, five } = await idleSeatsReleased();

    expect(await three.player.nextWallet()).toEqual(FULL_WALLET);
    expect(await five.player.nextWallet()).toEqual(FULL_WALLET);
  });

  describe("of a player who left a hand in the round", () => {
    test("waits for the hand, then is reported once", async () => {
      const { three, five } = await leftMidHand();

      await leave(five.player, 5);

      expect(await three.player.nextWallet()).toEqual({
        ...FULL_WALLET,
        balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
      });
      expect(three.player.wallets).toHaveLength(2);
    });

    test("is reported when the hand paid nothing", async () => {
      const { three, five } = await leftMidHand(BOTH_LOSE_SHOE);

      await leave(five.player, 5);

      expect(await three.player.nextWallet()).toEqual({
        ...FULL_WALLET,
        balanceCents: STARTING_GRANT_CENTS - BET_CENTS,
      });
    });

    test("waits for the hand on a page that connects meanwhile", async () => {
      const { three, five } = await leftMidHand();
      three.player.socket.close();
      const back = await join(three.guest.cookie);
      await mainTable().reportWallet(three.guest.id);
      const beforeTheRoundEnds = back.wallets.length;

      await leave(five.player, 5);

      expect(await back.nextWallet()).toMatchObject({
        balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
      });
      expect([beforeTheRoundEnds, back.wallets.length]).toEqual([0, 1]);
    });

    test("is reported on connecting when the round ended without them", async () => {
      const { three, five } = await leftMidHand();
      three.player.socket.close();
      await leave(five.player, 5);
      await outboxSent();

      const back = await join(three.guest.cookie);

      expect(await back.nextWallet()).toMatchObject({
        balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
      });
    });

    test("comes after the update that ends the round", async () => {
      const { three, five } = await leftMidHand();

      five.player.act(5, { type: "leave" });
      await three.player.nextWallet();

      const [ended, last] = three.player.received
        .filter((message) => !message.includes('"kind":"names"'))
        .slice(-2);
      expect(ended).toContain('"roundEnded"');
      expect(last).toContain('"kind":"wallet"');
    });
  });

  test("is reported after a payout the table died on", async () => {
    const guest = await leftUnpaid();
    await evictDurableObject(mainTable());
    const back = await join(guest.cookie);

    await runNextAlarm();

    expect(await back.nextWallet()).toEqual(FULL_WALLET);
    expect(back.wallets).toHaveLength(1);
  });

  test("is reported after three missed bets", async () => {
    const { three } = await releasedForMissedBets();
    await three.player.nextWallet();

    expect(await three.player.nextWallet()).toEqual(FULL_WALLET);
  });

  test("has a marker's debt once Postgres does", async () => {
    const { guest, player } = await brokeAtSeat();

    await postMarker(guest, crypto.randomUUID());

    expect(await player.nextWallet()).toEqual({
      ...AT_TABLE_WALLET,
      debtCents: MARKER_CENTS,
    });
  });

  test("isn't reported empty while Postgres won't take the payout", async () => {
    const guest = await leftUnpaid();
    const back = await join(guest.cookie);
    await mainTable().reportWallet(guest.id);

    await runNextAlarm();

    expect(await back.nextWallet()).toEqual(FULL_WALLET);
    expect(back.wallets).toEqual([FULL_WALLET]);
  });

  test("isn't reported from a read the leave overtook", async () => {
    const { guest, player } = await seated(3);
    await player.nextWallet();
    const slow = holdAnswer(WALLET_READ);
    const early = mainTable().reportWallet(guest.id);
    await slow.held();

    await leave(player, 3);
    const reported = await player.nextWallet();
    slow.release();
    await early;
    player.socket.send("ping");

    expect(reported).toEqual(FULL_WALLET);
    expect(await player.socket.next()).toBe("pong");
  });

  test("isn't reported from a read when Postgres won't take a leave made since", async () => {
    const { guest, player } = await seated(3);
    await player.nextWallet();
    const slow = holdAnswer(WALLET_READ);
    const early = mainTable().reportWallet(guest.id);
    await slow.held();
    vi.spyOn(console, "error").mockReturnValue();
    await refuseLedger("TRUE");

    await leave(player, 3);
    slow.release();
    await early;

    const messages = await unreadMessages(player);
    expect(
      messages.filter((message) => message.includes('"kind":"wallet"')),
    ).toEqual([]);
  });

  test("is read again after Postgres couldn't answer", async () => {
    skipRetryWait();
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await seated(3);
    await player.nextWallet();
    failNextQuery(WALLET_READ);

    await mainTable().reportWallet(guest.id);

    expect(await player.nextWallet()).toEqual(AT_TABLE_WALLET);
    expect(logged(log)).toMatchObject([
      { log: "walletUnread", user: guest.id },
    ]);
  });
});

/**
 * Has a report that failed try again after `waitMs`, or at once. A fake clock
 * moved that far would also time out what the sit still has on its way to
 * Postgres, and `tellTables` would then wait on a fake timer for good, which
 * keeps the table from evicting.
 */
function skipRetryWait(waitMs = 0): void {
  vi.spyOn(globalThis, "setTimeout").mockImplementation((run, ms) =>
    setRealTimeout(run, ms === RETRY_MS ? waitMs : ms),
  );
}

async function nameOf({ id }: Guest): Promise<string | undefined> {
  return (await readNames(db, [id])).get(id);
}

/** Every message the test hasn't read that was sent before now. */
async function unreadMessages({
  socket,
}: TablePlayer): Promise<ReadonlyArray<string>> {
  socket.send("ping");
  const messages = [];
  let message = await socket.next();
  while (message !== "pong") {
    messages.push(message);
    message = await socket.next();
  }
  return messages;
}

describe("the names of who's seated", () => {
  test("are none at an empty table", async () => {
    const viewer = await join((await createGuest()).cookie);

    expect(await viewer.nextNames()).toEqual([]);
  });

  test("go to a viewer who connects", async () => {
    const { guest } = await seated(3);

    const viewer = await join((await createGuest()).cookie);

    expect(await viewer.nextNames()).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
  });

  test("go to a viewer when someone sits", async () => {
    const viewer = await join((await createGuest()).cookie);
    await viewer.nextNames();

    const { guest } = await seated(3);
    await viewer.until("seatJoined");

    expect(await viewer.nextNames()).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
  });

  test("go to a viewer when someone leaves", async () => {
    const three = await seated(3);
    const five = await seated(5);
    const viewer = await join((await createGuest()).cookie);

    await leave(three.player, 3);
    await viewer.until("seatLeft");

    expect(await viewer.nextNames()).toEqual([
      { seat: 5, name: await nameOf(five.guest) },
    ]);
  });

  test("go to a viewer when someone picks a username", async () => {
    const { guest } = await seated(3);
    await saveGuest(guest, "picker@example.com");
    const viewer = await join((await createGuest()).cookie);
    await viewer.nextNames();

    await updateUser(guest, { username: "Lucky Ada" });

    expect(await viewer.nextNames()).toEqual([{ seat: 3, name: "lucky ada" }]);
  });

  test("are still right once the table has slept", async () => {
    const { guest, player } = await seated(3);
    await player.nextNames();
    await evictDurableObject(mainTable());

    await join((await createGuest()).cookie);

    expect(await player.nextNames()).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
  });

  test("come with no email or user id", async () => {
    const { guest, player } = await seated(3);
    await saveGuest(guest, "private@example.com");
    const viewer = await join((await createGuest()).cookie);
    await viewer.nextNames();

    await leave(player, 3);
    await viewer.until("seatLeft");
    await viewer.nextNames();

    const received = viewer.received.join("");
    expect(received).not.toContain(guest.id);
    expect(received).not.toContain("@");
  });

  test("aren't sent from a read a newer one overtook", async () => {
    const { player } = await seated(3);
    await player.nextNames();
    interceptQuery(NAMES_READ, async (read) => {
      await mainTable().reportNames();
      return read();
    });

    await mainTable().reportNames();

    const received = await unreadMessages(player);
    expect(
      received.filter((message) => message.includes('"kind":"names"')),
    ).toHaveLength(1);
  });

  test("are read again after Postgres couldn't answer", async () => {
    skipRetryWait();
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await seated(3);
    await player.nextNames();
    failNextQuery(NAMES_READ);

    await mainTable().reportNames();

    expect(await player.nextNames()).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
    expect(logged(log)).toMatchObject([{ log: "namesUnread" }]);
  });
});

describe("money Postgres doesn't have yet", () => {
  test("is paid by the alarm once Postgres takes it", async () => {
    const guest = await leftUnpaid();

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({ sittings: [], outbox: [] });
  });

  test("is kept when it breaks a CHECK, and paid once a deploy fixes that", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await seated(3);
    await asOwner(
      "ALTER TABLE ledger ADD CONSTRAINT a_bug CHECK (kind <> 'cashOut') NOT VALID",
    );
    try {
      await leave(player, 3);
      await failures(log, 1);
      expect((await stored()).outbox).toMatchObject([
        { entry: { userId: guest.id, kind: "cashOut" } },
      ]);
    } finally {
      await asOwner("ALTER TABLE ledger DROP CONSTRAINT a_bug");
    }

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
  });

  test("is paid once when the table dies before it hears back", async () => {
    const guest = await leftUnpaid();
    await sendEntries(
      { game: "blackjack", rules: DEFAULT_TABLE_RULES },
      (await stored()).outbox.map(({ entry }) => entry),
    );
    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect((await stored()).sittings).toHaveLength(1);
    await evictDurableObject(mainTable());

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({ sittings: [], outbox: [] });
  });

  test("doesn't hold back another player's", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const three = await seated(3);
    const five = await seated(5);
    await refuseLedger(`NEW.user_id = '${three.guest.id}'`);
    await leave(three.player, 3);

    await leave(five.player, 5);

    await waitFor(async () => {
      expect(await wallet(five.guest)).toEqual(FULL_WALLET);
    });
    await waitFor(async () => {
      expect((await stored()).outbox).toMatchObject([
        { entry: { userId: three.guest.id, kind: "cashOut" } },
      ]);
    });
  });

  test("is logged with whose it is", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await seated(3);
    await refuseLedger("NEW.kind = 'cashOut'");

    await leave(player, 3);

    const [sitting] = (await stored()).sittings;
    await waitFor(() => {
      expect(logged(log)).toContainEqual(
        expect.objectContaining({
          log: "outboxEntryFailed",
          table: "main",
          user: guest.id,
          ref: sitting?.ref,
          kind: "cashOut",
        }),
      );
    });
  });

  test("is logged when the alarm can't store its send", async () => {
    await leftUnpaid();
    const log = vi.spyOn(console, "error").mockReturnValue();
    await refuseStorage();

    await runNextAlarm();

    await waitFor(() => {
      expect(logged(log)).toContainEqual({
        log: "outboxSendFailed",
        table: "main",
        error: expect.stringContaining("No room"),
      });
    });
  });

  test("never closes a sitting before its earlier payment", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { three, five } = await dealtRound();
    await refuseLedger("NEW.kind = 'earlyCashOut'");
    await leave(three.player, 3);
    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    await five.player.until("roundEnded");
    await failures(log, 2);
    expect(await payouts(three.guest)).toEqual([]);
    await acceptAll();

    await runNextAlarm();
    await outboxSent();

    expect((await payouts(three.guest)).map(({ kind }) => kind)).toEqual([
      "earlyCashOut",
      "cashOut",
    ]);
  });

  test("never closes a sitting before its marker's debt", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await brokeAtSeat();
    await refuseLedger("NEW.kind = 'marker'");
    await mainTable().takeMarker(
      await openSittingOf(guest),
      crypto.randomUUID(),
    );
    await leave(player, 3);
    await failures(log, 2);
    expect(await payouts(guest)).toEqual([]);
    await acceptAll();

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toMatchObject({
      balanceCents: MARKER_CENTS,
      debtCents: MARKER_CENTS,
    });
  });

  test("is tried again after longer and longer waits", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { player } = await seated(3);
    await refuseLedger("TRUE");
    await leave(player, 3);
    const waits: Array<number> = [];

    for (let attempt = 1; attempt <= 8; attempt += 1) {
      await failures(log, attempt);
      const sentAt = (await stored()).outbox.map(({ dueAt }) => dueAt)[0] ?? 0;
      await runNextAlarm();
      waits.push(((await alarmTime()) ?? 0) - sentAt);
    }

    expect(waits).toEqual([
      2 * RETRY_MS,
      4 * RETRY_MS,
      8 * RETRY_MS,
      16 * RETRY_MS,
      32 * RETRY_MS,
      MAX_RETRY_MS,
      MAX_RETRY_MS,
      MAX_RETRY_MS,
    ]);
  });

  test("doesn't make a later entry wait as long", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const three = await seated(3);
    await refuseLedger("NEW.kind = 'cashOut'");
    await leave(three.player, 3);
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      await failures(log, attempt);
      await runNextAlarm();
    }
    await failures(log, 7);
    const five = await seated(5);

    await leave(five.player, 5);
    await failures(log, 8);

    expect(await runNextAlarm()).toBeLessThanOrEqual(RETRY_MS);
  });
});

/** Waits until this much has failed, a batch aside, since its entries are tried again alone. */
async function failures(log: LogSpy, count: number): Promise<void> {
  await waitFor(() => {
    expect(
      logged(log).filter((line) => line.log !== "outboxBatchFailed").length,
    ).toBeGreaterThanOrEqual(count);
  });
}

describe("a round that's over", () => {
  test("is in the history with who played it", async () => {
    const { three, five } = await dealtRound();
    const [threeRef, fiveRef] = (await stored()).sittings.map(({ ref }) => ref);
    await leave(three.player, 3);
    await seated(3);

    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    const { events } = await five.player.until("roundEnded");
    // Before a wait, which moves the clock on.
    const endedAt = Math.floor(Date.now() / 1000);
    await outboxSent();

    const [summary] = events.flatMap((event) =>
      event.type === "roundEnded" ? [event.summary] : [],
    );
    const { rows } = await db.query(
      `SELECT code AS "tableId", game, summary, ended_at AS "endedAt",
         (SELECT json_agg(json_build_array(seat, user_id, sitting_ref,
            wagered_cents, net_cents) ORDER BY seat)
          FROM round_players WHERE round_id = rounds.id) AS players,
         (SELECT json_agg(json_build_array(seat, moves) ORDER BY seat)
          FROM blackjack_hands WHERE round_id = rounds.id) AS hands
       FROM rounds JOIN tables ON tables.id = table_id
       JOIN round_details ON round_details.round_id = rounds.id
       WHERE rounds.id IN
         (SELECT round_id FROM round_players WHERE user_id = ANY ($1::uuid[]))`,
      [[three.guest.id, five.guest.id]],
    );
    expect(rows).toEqual([
      {
        tableId: "main",
        game: "blackjack",
        summary,
        endedAt: new Date(endedAt * 1000),
        players: [
          [3, three.guest.id, threeRef, BET_CENTS, BET_CENTS],
          [5, five.guest.id, fiveRef, BET_CENTS, BET_CENTS],
        ],
        hands: [
          [3, "S"],
          [5, "S"],
        ],
      },
    ]);
  });
});

const OWED_REF = "5b0c3f0e-3f0d-4c55-9a43-0d3f8f1f5c0a";

function roundRef(guest: Guest, index: number): string {
  return `${guest.id}:${index}`;
}

async function finishRound({
  three,
  five,
}: Awaited<ReturnType<typeof dealtRound>>): Promise<void> {
  three.player.act(3, { type: "stand" });
  await three.player.until("handStood");
  await five.player.until("turnStarted");
  five.player.act(5, { type: "stand" });
  await five.player.until("roundEnded");
}

/** As many unsent rounds as the table keeps, after a payout that's older than all of them. */
async function fillOutbox(guest: Guest, dueAt: number): Promise<void> {
  const { ref: sittingRef } = await openSittingOf(guest);
  const payout = payoutEntry(
    { userId: guest.id, tableId: "main", ref: OWED_REF },
    "cashOut",
    1,
  );
  const rounds = Array.from({ length: MAX_UNSENT_ROUNDS }, (_, index) => ({
    kind: "round" as const,
    ref: roundRef(guest, index),
    tableId: "main",
    endedAtSeconds: 1,
    summary: {},
    players: [
      {
        seat: 3,
        userId: guest.id,
        sittingRef,
        wageredCents: BET_CENTS,
        netCents: BET_CENTS,
      },
    ],
    outcome: "bust",
    hands: [
      {
        seat: 3,
        hand: 0,
        betCents: BET_CENTS,
        netCents: BET_CENTS,
        result: "win",
        isDoubled: false,
        isNatural: false,
        moves: "S",
        bestMoves: "S",
      },
    ],
    shoe: { cardsLeft: 40, hiLoCount: 0 },
  }));
  const outbox: ReadonlyArray<OutboxItem> = [payout, ...rounds].map(
    (entry) => ({ entry, attempts: 1, dueAt }),
  );
  await runInDurableObject(mainTable(), (_, { storage }) => {
    storage.sql.exec(
      "UPDATE table_record SET outbox = ?",
      JSON.stringify(outbox),
    );
  });
  await evictDurableObject(mainTable());
}

describe("rounds Postgres doesn't have yet", () => {
  test("lose the oldest past the cap, and never a payout", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const round = await dealtRound();
    const { guest } = round.three;
    await fillOutbox(guest, Date.now() + MAX_RETRY_MS);

    await finishRound(round);

    await waitFor(async () => {
      const refs = (await stored()).outbox.map(({ entry }) => entry.ref);
      expect(refs).toEqual([
        OWED_REF,
        ...Array.from({ length: MAX_UNSENT_ROUNDS - 1 }, (_, index) =>
          roundRef(guest, index + 1),
        ),
      ]);
    });
    expect(logged(log)).toMatchObject([
      { log: "roundDropped", ref: roundRef(guest, 0) },
    ]);
  });

  test("stay dropped when Postgres answers for them late", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const round = await dealtRound();
    const { guest } = round.three;
    await fillOutbox(guest, Date.now());
    const send = holdQuery(PAYOUT);
    await runAlarm();
    await send.held();
    await finishRound(round);

    send.release();

    await outboxSent();
    const { rows } = await db.query(
      `SELECT seq FROM rounds JOIN tables ON tables.id = table_id
       WHERE instance_id = $1 AND seq = 0`,
      [guest.id],
    );
    expect(rows).toEqual([{ seq: 0 }]);
  });
});

describe("while Postgres is down", () => {
  test("a hand in progress plays on, and is paid once it's back", async () => {
    // Not at once, or the names would be read over and over while it's down.
    skipRetryWait(POLL_MS);
    const log = vi.spyOn(console, "error").mockReturnValue();
    const round = await dealtRound();
    const postgres = stopPostgres();
    await finishRound(round);
    await leave(round.three.player, 3);
    await waitFor(() => {
      expect(logged(log)).toContainEqual(
        expect.objectContaining({ log: "outboxBatchFailed", entries: 1 }),
      );
    });
    postgres.start();

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(round.three.guest)).toEqual({
      ...FULL_WALLET,
      balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
    });
  });
});

describe("a batch Postgres refuses", () => {
  test("is logged once when its entries then go in alone", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const guest = await leftUnpaid();
    log.mockClear();
    interceptQuery(PAYOUT, () =>
      Promise.reject(new DatabaseError("Postgres is busy", 0, "error")),
    );

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(logged(log)).toEqual([
      expect.objectContaining({
        log: "outboxBatchFailed",
        entries: 1,
        error: expect.stringContaining("Postgres is busy"),
      }),
    ]);
  });
});

describe("the table's logs", () => {
  test("trace an action to its events", async () => {
    const log = vi.spyOn(console, "info").mockReturnValue();
    const { guest, player } = await seated(3);

    player.act(3, { type: "bet", amountCents: BET_CENTS });

    const { events } = await player.until("betPlaced");
    expect(logged(log)).toContainEqual({
      log: "applied",
      table: "main",
      user: guest.id,
      seat: 3,
      action: "bet",
      events: events.map(({ type }) => type),
      firstSeq: events.at(0)?.seq,
      lastSeq: events.at(-1)?.seq,
    });
  });

  test("say why an action was refused", async () => {
    const log = vi.spyOn(console, "info").mockReturnValue();
    const { guest, player } = await seated(3);

    player.act(3, { type: "hit" });

    expect(await player.next()).toMatchObject({ kind: "rejected" });
    expect(logged(log)).toContainEqual({
      log: "rejected",
      table: "main",
      user: guest.id,
      seat: 3,
      action: "hit",
      reason: "wrongPhase",
    });
  });

  test("have a timer that ran out", async () => {
    await dealtRound();
    const log = vi.spyOn(console, "info").mockReturnValue();
    vi.advanceTimersByTime(TURN_OVER_MS);

    await runAlarm();

    expect(logged(log)).toContainEqual(
      expect.objectContaining({
        log: "applied",
        user: null,
        action: "timerExpired",
        events: expect.arrayContaining(["handStood"]),
      }),
    );
  });

  test("never have a card, even when the round can't be stored", async () => {
    const logs = [
      vi.spyOn(console, "info").mockReturnValue(),
      vi.spyOn(console, "error").mockReturnValue(),
    ];
    const { three, five } = await dealtRound();
    three.player.act(3, { type: "stand" });
    await refuseRounds();
    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    await five.player.until("roundEnded");
    await waitFor(() => {
      expect(logs.flatMap(logged)).toContainEqual(
        expect.objectContaining({ log: "outboxEntryFailed", kind: "round" }),
      );
    });

    const lines = JSON.stringify(logs.flatMap(({ mock }) => mock.calls));
    expect(lines).toContain("holeCardRevealed");
    expect(lines).not.toMatch(/\b[HSCD][2-9TJQKA]\b/);
  });
});

type LogSpy = {
  readonly mock: { readonly calls: ReadonlyArray<ReadonlyArray<string>> };
};

const logLineSchema = z.record(z.string(), z.json());

/** What was logged, line by line. */
function logged(log: LogSpy): ReadonlyArray<z.infer<typeof logLineSchema>> {
  return log.mock.calls.map(([line]) =>
    logLineSchema.parse(JSON.parse(line ?? "")),
  );
}
