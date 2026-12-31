import { DEFAULT_TABLE_RULES } from "@aceface/engine/blackjack";
import { createTableRules } from "@aceface/engine/roulette";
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

import { sendEntries } from "./outbox.ts";
import { withoutDetails } from "./outboxItems.ts";
import type { RoundEntry } from "./outboxItems.ts";
import { payoutEntry, seatMarkerEntry } from "../ledgerEntries.ts";
import { buyIn, readWallet } from "../money.ts";
import type { LedgerTableSession } from "../money.ts";
import { requestPool, withClient } from "../postgres.ts";
import { acceptAll, refuseLedger } from "../testing/ledger.ts";
import { insertUser, playerWith } from "../testing/postgresPlayers.ts";
import {
  hangNextQuery,
  interceptQuery,
  stopPostgres,
  watchQueries,
} from "../testing/queries.ts";

/** As they were before Postgres, which a table stored then still has. */
const OLD_USER_ID = "u".repeat(32);
const ROULETTE = { game: "roulette", rules: createTableRules() } as const;
const BLACKJACK = { game: "blackjack", rules: DEFAULT_TABLE_RULES } as const;
const WALLET_CENTS = 700;

const db = requestPool();

let userId: string;
let tableSession: LedgerTableSession;

beforeEach(async () => {
  userId = await withClient((client) => playerWith(client, WALLET_CENTS));
  tableSession = await tableSessionOf(userId);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await acceptAll();
});

afterAll(() => db.end());

/** The player's whole wallet at a table. */
async function tableSessionOf(id: string): Promise<LedgerTableSession> {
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
        tableSessionId: tableSession.ref,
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

function playersWithNoTableSession(): RoundEntry["players"] {
  return roundOf().players.map((player) => ({
    ...player,
    tableSessionId: undefined,
  }));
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

  test.each([
    { table: ROULETTE, shoe: null },
    { table: BLACKJACK, shoe: { cardsLeft: 40, hiLoCount: 0 } },
  ])(
    "of $table.game without its details is recorded with its players' money",
    async ({ table, shoe }) => {
      const round = withoutDetails(roundOf({ shoe }));

      const { recorded } = await sendEntries(table, [round]);

      expect(recorded).toEqual([round]);
      const { rows } = await db.query(
        `SELECT has_details, wagered_cents, net_cents
         FROM round_players JOIN rounds ON rounds.id = round_id
         WHERE user_id = $1`,
        [userId],
      );
      expect(rows).toEqual([
        { has_details: false, wagered_cents: 100, net_cents: 100 },
      ]);
    },
  );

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
    [
      "in a table session that never was",
      () => ({
        players: roundOf().players.map((player) => ({
          ...player,
          tableSessionId: crypto.randomUUID(),
        })),
      }),
    ],
    [
      "stored before it had an outcome or a table session",
      () => ({ outcome: undefined, players: playersWithNoTableSession() }),
    ],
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

  test("with no table session, as the Worker before them sends it, is one to send again", async () => {
    const round = roundOf({ players: playersWithNoTableSession() });

    const result = await sendEntries(ROULETTE, [round]);

    expect(result).toMatchObject({
      recorded: [],
      refused: [],
      failures: [{ entry: round }],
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
      { ...tableSession, userId: OLD_USER_ID },
      "cashOut",
      WALLET_CENTS,
    );
    const ours = payoutEntry(tableSession, "cashOut", WALLET_CENTS);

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
    const cashOut = payoutEntry({ ...tableSession, userId: id }, "cashOut", 1);

    const { refused } = await sendEntries(ROULETTE, [cashOut]);

    expect(refused).toMatchObject([{ entry: cashOut }]);
  });

  test("of a marker from before Postgres, with no table session, is refused for good", async () => {
    const marker = {
      ...seatMarkerEntry(tableSession, crypto.randomUUID()),
      tableSessionId: undefined,
    };

    const { refused } = await sendEntries(ROULETTE, [marker]);

    expect(refused).toMatchObject([{ entry: marker }]);
  });

  test("of a marker in a table session that never was is refused for good", async () => {
    const marker = seatMarkerEntry(
      { ...tableSession, ref: crypto.randomUUID() },
      crypto.randomUUID(),
    );

    const { refused } = await sendEntries(ROULETTE, [marker]);

    expect(refused).toMatchObject([{ entry: marker }]);
  });

  test("that's refused doesn't hold back the player's own", async () => {
    const wrong = payoutEntry(
      { ...tableSession, ref: crypto.randomUUID() },
      "earlyCashOut",
      1,
    );
    const right = payoutEntry(tableSession, "cashOut", WALLET_CENTS);

    await sendEntries(ROULETTE, [wrong, right]);

    expect(await balanceOf(userId)).toBe(WALLET_CENTS);
  });

  test("that fails for now is one to send again", async () => {
    const cashOut = payoutEntry(tableSession, "cashOut", WALLET_CENTS);
    await refuseLedger("TRUE");

    const result = await sendEntries(ROULETTE, [cashOut]);

    expect(result).toMatchObject({
      recorded: [],
      refused: [],
      failures: [{ entry: cashOut }],
    });
  });

  test("that breaks a table's own CHECK is one to send again, and goes in once it's right", async () => {
    const wrong = payoutEntry(tableSession, "cashOut", -1);

    const { refused, failures } = await sendEntries(ROULETTE, [wrong]);
    await sendEntries(ROULETTE, [
      payoutEntry(tableSession, "cashOut", WALLET_CENTS),
    ]);

    expect(refused).toEqual([]);
    expect(failures).toMatchObject([{ entry: wrong }]);
    expect(await balanceOf(userId)).toBe(WALLET_CENTS);
  });

  test("goes in when a round with it is refused", async () => {
    const cashOut = payoutEntry(tableSession, "cashOut", WALLET_CENTS);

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
    payoutEntry(tableSession, "cashOut", WALLET_CENTS),
    payoutEntry(await tableSessionOf(other), "cashOut", WALLET_CENTS),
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
  const cashOut = payoutEntry(tableSession, "cashOut", WALLET_CENTS);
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
    payoutEntry(tableSession, "cashOut", WALLET_CENTS),
  ]);

  expect(result).toEqual({
    recorded: [],
    refused: [],
    failures: [],
    batchError: expect.any(Error),
  });
});
