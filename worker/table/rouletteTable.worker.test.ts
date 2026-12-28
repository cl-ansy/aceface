import { MARKER_CENTS } from "@aceface/engine";
import {
  createTableRules,
  MISSED_WINDOWS_BEFORE_RELEASE,
  roulette,
  spotCreditCents,
} from "@aceface/engine/roulette";
import type {
  Bets,
  Pocket,
  RoundSummary,
  SeatNumber,
} from "@aceface/engine/roulette";
import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { exports } from "cloudflare:workers";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import { ROULETTE_TABLE, STARTING_GRANT_CENTS } from "../../apiContract.ts";
import { readWallet } from "../money.ts";
import { requestPool } from "../postgres.ts";
import { sendEntries } from "./outbox.ts";
import type { OutboxItem } from "./outboxItems.ts";
import { createGuest, ORIGIN, stubTurnstile } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { acceptAll, refuseRounds } from "../testing/ledger.ts";
import { dropInstance, joinRoulette, tableNamed } from "../testing/seats.ts";
import type { RoulettePlayer } from "../testing/seats.ts";
import { waitFor } from "../testing/waitFor.ts";

const RED: Bets = { red: 1000 };
const BLACK_AND_ZEROS: Bets = { black: 2000, "0-00": 500 };

const db = requestPool();

afterAll(() => db.end());

let players: Array<RoulettePlayer> = [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  vi.spyOn(console, "info").mockReturnValue();
  stubTurnstile(true);
  await clearTable();
});

afterEach(async () => {
  for (const { socket } of players) {
    socket.close();
  }
  players = [];
  await waitFor(async () => {
    const attached = await runInDurableObject(
      table(),
      (_, state) => state.getWebSockets().length,
    );
    expect(attached).toBe(0);
  });
  await acceptAll();
  await acceptStorage();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function table() {
  return tableNamed(ROULETTE_TABLE);
}

async function clearTable(): Promise<void> {
  const state = roulette.openTable(createTableRules(), Date.now(), () => 0);
  await dropInstance(table());
  await runInDurableObject(table(), async (_, { storage }) => {
    storage.sql.exec(
      `UPDATE table_record
       SET instance_id = ?, state = ?, sittings = '[]', pending_sit = 'null', outbox = '[]'`,
      crypto.randomUUID(),
      JSON.stringify(state),
    );
    await storage.deleteAlarm();
  });
  await evictDurableObject(table());
}

type Seated = {
  readonly guest: Guest;
  readonly player: RoulettePlayer;
  readonly seat: SeatNumber;
};

async function seated(seat: SeatNumber): Promise<Seated> {
  const guest = await createGuest();
  const player = await joinRoulette(guest.cookie);
  players.push(player);
  player.sit(seat);
  await player.until("seatJoined");
  return { guest, player, seat };
}

async function bet({ player, seat }: Seated, bets: Bets): Promise<void> {
  player.act(seat, { type: "setBets", bets });
  await player.until("betsSet");
}

type Stored = {
  readonly state: {
    readonly lastRound: RoundSummary | null;
    readonly nextDeadline: { readonly at: number } | null;
  };
  readonly sittings: ReadonlyArray<unknown>;
  readonly outbox: ReadonlyArray<OutboxItem>;
};

function stored(): Promise<Stored> {
  return runInDurableObject(table(), (_, { storage }) => {
    const { record } = storage.sql
      .exec<{ record: string }>(
        `SELECT json_object('state', json(state), 'sittings', json(sittings),
           'outbox', json(outbox)) AS record FROM table_record`,
      )
      .one();
    const parsed: Stored = JSON.parse(record);
    return parsed;
  });
}

/** Moves the clock to the table's next alarm and runs it. */
async function runNextAlarm(): Promise<void> {
  const at = await runInDurableObject(table(), (_, { storage }) =>
    storage.getAlarm(),
  );
  if (at === null) {
    throw new Error("The table has no alarm");
  }
  vi.setSystemTime(Math.max(at, Date.now()));
  await runDurableObjectAlarm(table());
}

async function outboxSent(): Promise<void> {
  await waitFor(async () => {
    expect((await stored()).outbox).toEqual([]);
  });
}

/** Has the table's storage refuse every change until `acceptStorage`. */
async function refuseStorage(): Promise<void> {
  await runInDurableObject(table(), (_, { storage }) => {
    storage.sql.exec(
      "CREATE TRIGGER full BEFORE UPDATE ON table_record BEGIN SELECT RAISE(ABORT, 'No room'); END",
    );
  });
}

async function acceptStorage(): Promise<void> {
  await runInDurableObject(table(), (_, { storage }) => {
    storage.sql.exec("DROP TRIGGER IF EXISTS full");
  });
}

/** What the bets come to when the ball lands here. */
function net(bets: Bets, pocket: Pocket): number {
  return Object.entries(bets).reduce(
    (sum, [spot, cents]) => sum + spotCreditCents(spot, cents, pocket) - cents,
    0,
  );
}

/** The number in the update that has it, which is only sent once. */
async function drawnFor({ player }: Seated): Promise<Pocket> {
  const { events } = await player.until("numberDrawn");
  const drawn = events.find((event) => event.type === "numberDrawn");
  if (drawn === undefined) {
    throw new Error("The update has no number");
  }
  return drawn.pocket;
}

async function leave(...leaving: ReadonlyArray<Seated>): Promise<void> {
  for (const { player, seat } of leaving) {
    player.act(seat, { type: "leave" });
    await player.until("seatLeft");
  }
  await outboxSent();
}

async function walletCents({ guest }: Seated): Promise<number | undefined> {
  return (await readWallet(db, guest.id))?.balanceCents;
}

async function ledgerCents({ guest }: Seated): Promise<number | undefined> {
  const { rows } = await db.query<{ cents: number }>(
    `SELECT sum(balance_change_cents)::bigint AS cents FROM ledger
     WHERE user_id = $1`,
    [guest.id],
  );
  return rows[0]?.cents;
}

async function ledgerKinds({ guest }: Seated): Promise<ReadonlyArray<string>> {
  const { rows } = await db.query<{ kind: string }>(
    "SELECT kind FROM ledger WHERE user_id = $1 ORDER BY id",
    [guest.id],
  );
  return rows.map(({ kind }) => kind);
}

async function openSittings({ guest }: Seated): Promise<number | undefined> {
  const { rows } = await db.query<{ n: number }>(
    "SELECT count(*) AS n FROM open_sittings WHERE user_id = $1",
    [guest.id],
  );
  return rows[0]?.n;
}

/** The player's rounds in the history, with what each seat in them came to. */
async function rounds({ guest }: Seated) {
  const { rows } = await db.query<{
    game: string;
    tableId: string;
    outcome: string;
    pocket: string;
    players: ReadonlyArray<ReadonlyArray<string | number>>;
  }>(
    `SELECT game, code AS "tableId", outcome, summary ->> 'pocket' AS pocket,
       (SELECT json_agg(json_build_array(seat, user_id, wagered_cents, net_cents)
          ORDER BY seat)
        FROM round_players AS everyone
        WHERE everyone.round_id = rounds.id) AS players
     FROM rounds JOIN tables ON tables.id = table_id
     JOIN round_players ON round_players.round_id = rounds.id
     JOIN round_details ON round_details.round_id = rounds.id
     WHERE user_id = $1`,
    [guest.id],
  );
  return rows;
}

/** Two players bet and both ask for the spin. */
async function spunTogether() {
  const [one, two] = [await seated(1), await seated(2)];
  await bet(one, RED);
  await bet(two, BLACK_AND_ZEROS);
  one.player.act(1, { type: "ready" });
  two.player.act(2, { type: "ready" });
  const pockets = [await drawnFor(one), await drawnFor(two)] as const;
  return { one, two, pockets };
}

describe("two players on one spin", () => {
  test("are sent the same number", async () => {
    const { pockets } = await spunTogether();

    expect(pockets[0]).toBe(pockets[1]);
  });

  test("settle to their wallets when they leave", async () => {
    const { one, two, pockets } = await spunTogether();

    await leave(one, two);

    expect([await walletCents(one), await walletCents(two)]).toEqual([
      STARTING_GRANT_CENTS + net(RED, pockets[0]),
      STARTING_GRANT_CENTS + net(BLACK_AND_ZEROS, pockets[0]),
    ]);
  });

  test("have wallets that are the sum of their ledgers", async () => {
    const { one, two } = await spunTogether();

    await leave(one, two);

    expect([await ledgerCents(one), await ledgerCents(two)]).toEqual([
      await walletCents(one),
      await walletCents(two),
    ]);
  });

  test("have no sitting left once they leave", async () => {
    const { one, two } = await spunTogether();

    await leave(one, two);

    expect([await openSittings(one), await openSittings(two)]).toEqual([0, 0]);
  });

  test("have one round in the history", async () => {
    const { one, two, pockets } = await spunTogether();
    await outboxSent();

    expect(await rounds(one)).toEqual([
      {
        game: "roulette",
        tableId: ROULETTE_TABLE,
        outcome: pockets[0],
        pocket: pockets[0],
        players: [
          [1, one.guest.id, 1000, net(RED, pockets[0])],
          [2, two.guest.id, 2500, net(BLACK_AND_ZEROS, pockets[0])],
        ],
      },
    ]);
  });
});

test("the betting deadline's alarm draws and pays", async () => {
  const one = await seated(1);
  await seated(2);
  await bet(one, RED);

  await runNextAlarm();

  const pocket = await drawnFor(one);
  await leave(one);
  expect(await walletCents(one)).toBe(STARTING_GRANT_CENTS + net(RED, pocket));
});

/** The draw is made, and storage refuses it. */
async function lostSpin() {
  const logs = [
    vi.spyOn(console, "error").mockReturnValue(),
    vi.spyOn(console, "info").mockReturnValue(),
  ];
  const one = await seated(1);
  await bet(one, RED);
  await refuseStorage();
  await runNextAlarm();
  await acceptStorage();
  await evictDurableObject(table());
  return { one, logs };
}

describe("a table that dies before a spin is stored", () => {
  test("sends nobody its number", async () => {
    const { one } = await lostSpin();

    await runNextAlarm();
    await drawnFor(one);

    const sent = one.player.received.filter((text) =>
      text.includes("numberDrawn"),
    );
    expect(sent).toHaveLength(1);
  });

  test("logs no number", async () => {
    const { logs } = await lostSpin();

    const lines = logs.flatMap(({ mock }) => mock.calls.flat().map(String));
    expect(lines.some((line) => line.includes("timerFailed"))).toBe(true);
    expect(lines.filter((line) => line.includes("pocket"))).toEqual([]);
  });

  test("draws again and pays that once", async () => {
    const { one } = await lostSpin();

    await runNextAlarm();
    const pocket = await drawnFor(one);
    await leave(one);

    expect(await walletCents(one)).toBe(
      STARTING_GRANT_CENTS + net(RED, pocket),
    );
    expect(await rounds(one)).toMatchObject([{ pocket }]);
  });
});

/** The spin is stored and sent, and Postgres doesn't have its round. */
async function unrecordedSpin() {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const one = await seated(1);
  await bet(one, RED);
  await refuseRounds();
  one.player.act(1, { type: "ready" });
  const pocket = await drawnFor(one);
  await waitFor(async () => {
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("outboxEntryFailed"),
    );
  });
  await acceptAll();
  return { one, pocket };
}

describe("a table that dies once a spin is stored", () => {
  test("keeps the number it sent", async () => {
    const { pocket } = await unrecordedSpin();

    await evictDurableObject(table());

    expect((await stored()).state.lastRound?.pocket).toBe(pocket);
  });

  test("pays once", async () => {
    const { one, pocket } = await unrecordedSpin();

    await evictDurableObject(table());
    await runNextAlarm();
    await leave(one);

    expect(await walletCents(one)).toBe(
      STARTING_GRANT_CENTS + net(RED, pocket),
    );
  });

  test("records its round once when Postgres already had it", async () => {
    const { one, pocket } = await unrecordedSpin();
    const { outbox } = await stored();
    await sendEntries(
      { game: "roulette", rules: createTableRules() },
      outbox.map(({ entry }) => entry),
    );

    await evictDurableObject(table());
    await runNextAlarm();
    await outboxSent();

    expect(await rounds(one)).toMatchObject([
      { pocket, players: [[1, one.guest.id, 1000, net(RED, pocket)]] },
    ]);
  });
});

describe("every sitting ends in one cashOut", () => {
  const ENDED = ["grant", "buyIn", "cashOut"];

  test("when a player leaves with chips down", async () => {
    const one = await seated(1);
    await bet(one, RED);

    await leave(one);

    expect(await ledgerKinds(one)).toEqual(ENDED);
    expect(await walletCents(one)).toBe(STARTING_GRANT_CENTS);
  });

  test("when a player misses three windows", async () => {
    const [one, idle] = [await seated(1), await seated(2)];

    for (let window = 0; window < MISSED_WINDOWS_BEFORE_RELEASE; window += 1) {
      await bet(one, RED);
      await outboxSent();
      await runNextAlarm();
      await drawnFor(one);
    }
    await outboxSent();

    expect(await ledgerKinds(idle)).toEqual(ENDED);
    expect(await walletCents(idle)).toBe(STARTING_GRANT_CENTS);
  });

  test("when nobody bets", async () => {
    const [one, two] = [await seated(1), await seated(2)];

    await runNextAlarm();
    await outboxSent();

    expect(await ledgerKinds(one)).toEqual(ENDED);
    expect(await ledgerKinds(two)).toEqual(ENDED);
  });
});

test("a marker goes to a broke player's seat, with its debt in the wallet", async () => {
  const one = await seated(1);
  await runInDurableObject(table(), (_, { storage }) => {
    storage.sql.exec(
      "UPDATE table_record SET state = json_set(state, '$.seats.1.balanceCents', 0)",
    );
  });
  await evictDurableObject(table());

  const response = await exports.default.fetch(`${ORIGIN}/api/wallet/markers`, {
    method: "POST",
    headers: {
      cookie: one.guest.cookie,
      origin: ORIGIN,
      "idempotency-key": crypto.randomUUID(),
    },
  });

  expect(await response.json()).toEqual({ applied: true });
  const { view } = await one.player.until("seatCredited");
  expect(view.seats[1]?.balanceCents).toBe(MARKER_CENTS);
  await outboxSent();
  expect((await readWallet(db, one.guest.id))?.debtCents).toBe(MARKER_CENTS);
});
