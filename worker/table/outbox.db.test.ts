import { DEFAULT_TABLE_RULES } from "@aceface/engine/blackjack";
import {
  createTableRules,
  SEAT_NUMBERS,
  SPOTS,
} from "@aceface/engine/roulette";
import type { RoundSummary } from "@aceface/engine/roulette";
import { runInDurableObject } from "cloudflare:test";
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

import { MAX_UNSENT_ROUNDS, newItem, sendEntries } from "./outbox.ts";
import type { RoundEntry } from "./outbox.ts";
import { buyIn, payoutEntry, readWallet, seatMarkerEntry } from "../money.ts";
import type { LedgerSitting } from "../money.ts";
import { requestPool, withClient } from "../postgres.ts";
import { acceptAll, refuseLedger } from "../testing/ledger.ts";
import { insertUser, playerWith } from "../testing/postgresPlayers.ts";
import {
  hangNextQuery,
  interceptQuery,
  stopPostgres,
  watchQueries,
} from "../testing/queries.ts";
import { tableNamed } from "../testing/seats.ts";

/** https://developers.cloudflare.com/durable-objects/platform/limits/ */
const MAX_ROW_BYTES = 8_000_000;
/** One more digit on every spot, and the message that sets the bets is past `MAX_MESSAGE_BYTES`. */
const LONGEST_AMOUNT_CENTS = 10 ** 14;
/** As they were before Postgres, which a table stored then still has. */
const OLD_USER_ID = "u".repeat(32);
const ROULETTE = { game: "roulette", rules: createTableRules() } as const;
const BLACKJACK = { game: "blackjack", rules: DEFAULT_TABLE_RULES } as const;
const WALLET_CENTS = 700;

const db = requestPool();

let userId: string;
let sitting: LedgerSitting;

beforeEach(async () => {
  userId = await withClient((client) => playerWith(client, WALLET_CENTS));
  sitting = await sittingOf(userId);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await acceptAll();
});

afterAll(() => db.end());

/** The player's whole wallet at a table. */
async function sittingOf(id: string): Promise<LedgerSitting> {
  const opened = { userId: id, tableId: "roulette", ref: crypto.randomUUID() };
  await buyIn(db, opened);
  return opened;
}

/** A roulette round the player won. */
function roundOf(changes: Partial<RoundEntry> = {}): RoundEntry {
  return {
    kind: "round",
    ref: `${crypto.randomUUID()}:12`,
    tableId: "roulette",
    endedAtSeconds: 1_798_286_400,
    summary: { pocket: "17" },
    players: [
      {
        seat: 1,
        userId,
        sittingRef: sitting.ref,
        wageredCents: 100,
        netCents: 100,
      },
    ],
    outcome: "17",
    hands: [],
    shoe: null,
    ...changes,
  };
}

async function roundsAt({ ref }: RoundEntry): Promise<ReadonlyArray<unknown>> {
  const { rows } = await db.query<{
    code: string;
    game: string;
    seq: number;
    outcome: string;
  }>(
    `SELECT code, game, rules, seq, ended_at, outcome, summary
     FROM tables JOIN rounds ON table_id = tables.id
     JOIN round_details ON round_id = rounds.id
     WHERE instance_id = $1`,
    [ref.split(":")[0]],
  );
  return rows;
}

async function balanceOf(id: string): Promise<number | undefined> {
  return (await readWallet(db, id))?.balanceCents;
}

describe("a round", () => {
  test("is recorded with its table, whose rules leave out the time limits", async () => {
    const round = roundOf();

    await sendEntries(ROULETTE, [round]);

    const { bettingWindowMs, ...rules } = ROULETTE.rules;
    expect(bettingWindowMs).toBeGreaterThan(0);
    expect(await roundsAt(round)).toEqual([
      {
        code: "roulette",
        game: "roulette",
        rules,
        seq: 12,
        ended_at: new Date("2026-12-26T12:00:00Z"),
        outcome: "17",
        summary: { pocket: "17" },
      },
    ]);
  });

  test("that's already in is recorded, once", async () => {
    const round = roundOf();
    await sendEntries(ROULETTE, [round]);

    const again = await sendEntries(ROULETTE, [round]);

    expect(again.recorded).toEqual([round]);
    expect(await roundsAt(round)).toHaveLength(1);
  });

  test.each<[string, () => Partial<RoundEntry>]>([
    ["with nobody in it", () => ({ players: [] })],
    [
      "of a player with no wallet",
      () => ({
        players: roundOf().players.map((player) => ({
          ...player,
          userId: crypto.randomUUID(),
        })),
      }),
    ],
    [
      "of a player from before Postgres",
      () => ({
        players: roundOf().players.map((player) => ({
          ...player,
          userId: OLD_USER_ID,
        })),
      }),
    ],
    ["stored before it had an outcome", () => ({ outcome: undefined })],
    ["that breaks a table's own CHECK", () => ({ outcome: "" })],
  ])("%s is refused for good", async (_name, changes) => {
    const round = roundOf(changes());

    const result = await sendEntries(ROULETTE, [round]);

    expect(result).toMatchObject({
      recorded: [],
      refused: [{ entry: round }],
      failures: [],
    });
    expect(await roundsAt(round)).toEqual([]);
  });

  test("of blackjack with no hands is refused for good", async () => {
    const round = roundOf();

    const { refused } = await sendEntries(BLACKJACK, [round]);

    expect(refused).toMatchObject([{ entry: round }]);
  });

  test("that's refused doesn't hold back the next", async () => {
    const [wrong, right] = [roundOf({ players: [] }), roundOf()];

    const { recorded } = await sendEntries(ROULETTE, [wrong, right]);

    expect(recorded).toEqual([right]);
  });
});

describe("money", () => {
  test("of a player from before Postgres is refused for good, and the rest is paid", async () => {
    const theirs = payoutEntry(
      { ...sitting, userId: OLD_USER_ID },
      "cashOut",
      WALLET_CENTS,
    );
    const ours = payoutEntry(sitting, "cashOut", WALLET_CENTS);

    const result = await sendEntries(ROULETTE, [theirs, ours]);

    expect(result).toMatchObject({
      recorded: [ours],
      refused: [{ entry: theirs }],
      failures: [],
    });
    expect(await balanceOf(userId)).toBe(WALLET_CENTS);
  });

  test("of a player with no wallet is refused for good", async () => {
    const id = await withClient(insertUser);
    const cashOut = payoutEntry({ ...sitting, userId: id }, "cashOut", 1);

    const { refused } = await sendEntries(ROULETTE, [cashOut]);

    expect(refused).toMatchObject([{ entry: cashOut }]);
  });

  test("of a marker from before Postgres, with no sitting, is refused for good", async () => {
    const marker = {
      ...seatMarkerEntry(sitting, crypto.randomUUID()),
      sittingRef: undefined,
    };

    const { refused } = await sendEntries(ROULETTE, [marker]);

    expect(refused).toMatchObject([{ entry: marker }]);
  });

  test("that's refused doesn't hold back the player's own", async () => {
    const wrong = payoutEntry(
      { ...sitting, ref: crypto.randomUUID() },
      "earlyCashOut",
      1,
    );
    const right = payoutEntry(sitting, "cashOut", WALLET_CENTS);

    await sendEntries(ROULETTE, [wrong, right]);

    expect(await balanceOf(userId)).toBe(WALLET_CENTS);
  });

  test("that fails for now is one to send again", async () => {
    const cashOut = payoutEntry(sitting, "cashOut", WALLET_CENTS);
    await refuseLedger("TRUE");

    const result = await sendEntries(ROULETTE, [cashOut]);

    expect(result).toMatchObject({
      recorded: [],
      refused: [],
      failures: [{ entry: cashOut }],
    });
  });

  test("that breaks a table's own CHECK is one to send again, and goes in once it's right", async () => {
    const wrong = payoutEntry(sitting, "cashOut", -1);

    const { refused, failures } = await sendEntries(ROULETTE, [wrong]);
    await sendEntries(ROULETTE, [
      payoutEntry(sitting, "cashOut", WALLET_CENTS),
    ]);

    expect(refused).toEqual([]);
    expect(failures).toMatchObject([{ entry: wrong }]);
    expect(await balanceOf(userId)).toBe(WALLET_CENTS);
  });

  test("goes in when a round with it is refused", async () => {
    const cashOut = payoutEntry(sitting, "cashOut", WALLET_CENTS);

    const { recorded } = await sendEntries(ROULETTE, [
      roundOf({ players: [] }),
      cashOut,
    ]);

    expect(recorded).toEqual([cashOut]);
  });
});

test("nothing more is sent once an entry is never answered", async () => {
  const [first, second] = [roundOf(), roundOf()];
  hangNextQuery(/save_round/);

  const result = await sendEntries(ROULETTE, [first, second]);

  expect(result).toMatchObject({
    recorded: [],
    refused: [],
    failures: [{ entry: first }],
  });
  expect(await roundsAt(second)).toEqual([]);
});

test("nothing more is sent once the money is never answered", async () => {
  const other = await withClient((client) => playerWith(client, WALLET_CENTS));
  const entries = [
    payoutEntry(sitting, "cashOut", WALLET_CENTS),
    payoutEntry(await sittingOf(other), "cashOut", WALLET_CENTS),
    roundOf(),
  ];
  hangNextQuery(/record_entries/);
  const queries = watchQueries();

  const result = await sendEntries(ROULETTE, entries);

  expect(queries.sent()).toEqual([expect.stringContaining("record_entries")]);
  expect(result).toEqual({
    recorded: [],
    refused: [],
    failures: [],
    batchError: expect.any(Error),
  });
});

test("no round is sent once money sent alone is never answered", async () => {
  const cashOut = payoutEntry(sitting, "cashOut", WALLET_CENTS);
  const round = roundOf();
  interceptQuery(/record_entries/, () =>
    Promise.reject(new DatabaseError("Postgres is busy", 0, "error")),
  );
  hangNextQuery(/record_entries/);

  const result = await sendEntries(ROULETTE, [cashOut, round]);

  expect(result).toMatchObject({
    recorded: [],
    refused: [],
    failures: [{ entry: cashOut }],
  });
  expect(await roundsAt(round)).toEqual([]);
});

test("nothing is refused while Postgres is down", async () => {
  stopPostgres();

  const result = await sendEntries(ROULETTE, [
    roundOf(),
    payoutEntry(sitting, "cashOut", WALLET_CENTS),
  ]);

  expect(result).toEqual({
    recorded: [],
    refused: [],
    failures: [],
    batchError: expect.any(Error),
  });
});

/** Every seat with a bet on every spot. */
function largestRound(index: number): RoundEntry {
  const bets = Object.fromEntries(
    SPOTS.map(({ id }) => [id, LONGEST_AMOUNT_CENTS]),
  );
  const netCents = -LONGEST_AMOUNT_CENTS * SPOTS.length;
  const summary: RoundSummary = {
    pocket: "00",
    seats: SEAT_NUMBERS.map((seat) => ({ seat, bets, netCents })),
  };
  return {
    kind: "round",
    ref: `${crypto.randomUUID()}:${1_000_000 + index}`,
    tableId: "R234567",
    endedAtSeconds: 1_798_286_400,
    summary,
    players: SEAT_NUMBERS.map((seat) => ({
      seat,
      userId: crypto.randomUUID(),
      sittingRef: crypto.randomUUID(),
      wageredCents: -netCents,
      netCents,
    })),
    outcome: "00",
    hands: [],
    shoe: null,
  };
}

test("a full outbox of the largest rounds fits in the table's row", async () => {
  const outbox = Array.from({ length: MAX_UNSENT_ROUNDS }, (_, index) =>
    newItem(largestRound(index), Date.now()),
  );

  const rowBytes = await runInDurableObject(
    tableNamed("roulette"),
    (_, { storage }) => {
      storage.sql.exec(
        "UPDATE table_record SET outbox = ?",
        JSON.stringify(outbox),
      );
      return storage.sql
        .exec<{ bytes: number }>(
          "SELECT length(state) + length(sittings) + length(outbox) AS bytes FROM table_record",
        )
        .one().bytes;
    },
  );

  expect(rowBytes).toBeLessThan(MAX_ROW_BYTES);
});
