import { MARKER_CENTS } from "@aceface/engine/blackjack";
import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { z } from "zod";

import { MAIN_TABLE } from "../../apiContract.ts";
import { buyIn, openWallet } from "../money.ts";
import { requestPool } from "../postgres.ts";
import { tableNamed } from "../testing/seats.ts";
import storedRow from "../testing/storedRow.json";
import { waitFor } from "../testing/waitFor.ts";
import type { StoredOutboxItem } from "./storedColumns.ts";

// A row as a table stored it while the database refused its money. It stands
// for the tables already out there, so a change to a column never regenerates it.

/** Has a seat, and a marker the database hasn't heard of. */
const BORROWER = {
  id: "5LekVNnl7AHtJHycS4bm9ARRi9DsuRo7",
  ref: "f5190053-4f85-42eb-92c2-db9bdf6b8607",
};
/** Left between rounds, and the database doesn't have their `cashOut`. */
const OWED = {
  id: "pboCbdftYl7vs2CiThXdARzzocOOZpMV",
  ref: "49a1a509-cfde-41a3-a486-9b4370169b3f",
};
/** Left with a hand still in the round. */
const SETTLING = {
  id: "ZyM5yckxL9LmY0iTKg0F0Ptp3ptyNJ8X",
  ref: "5d89aed1-8f37-4b20-b95c-cd06ab0cfb6b",
};
/** Paid their buy-in and never got the seat. */
const SITTING_DOWN = {
  id: "TiZ0Eszzhr8iNsJakAIuFK34Q089QaCy",
  ref: "4a8b7299-4671-442a-889d-864461e8bfc3",
};
const MARKER_KEY = "a19b8d71-7ec1-4592-8fba-55748b98b9d5";

/**
 * After every time in the row. It's far off so workerd, which has the real
 * clock, never runs an alarm set from it. The row's own times have passed, so
 * workerd may run the restored alarm before the test does, and a second run
 * is harmless.
 */
const LOADED_AT = Date.UTC(2100, 0, 1);

const logLineSchema = z.object({
  log: z.string(),
  kind: z.string().optional(),
  user: z.string().nullish(),
  balanceChangeCents: z.number().optional(),
  debtChangeCents: z.number().optional(),
});
type LogLine = z.infer<typeof logLineSchema>;
const db = requestPool();

async function openPlayer({ id, ref }: typeof OWED): Promise<void> {
  await db.query(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified")
     VALUES ($1, 'Guest', $2, false)`,
    [id, `${id}@example.com`],
  );
  await openWallet(db, id);
  await buyIn(db, { userId: id, tableId: MAIN_TABLE, ref });
}

/** The row's players as ones Postgres knows, who have bought in, and the ids that take the place of the row's. */
async function knownPlayers() {
  const replaced = new Map<string, string>();
  const known = async ({ id, ref }: typeof OWED) => {
    const player = { id: crypto.randomUUID(), ref: crypto.randomUUID() };
    replaced.set(id, player.id).set(ref, player.ref);
    await openPlayer(player);
    return player;
  };
  return {
    borrower: await known(BORROWER),
    owed: await known(OWED),
    settling: await known(SETTLING),
    sittingDown: await known(SITTING_DOWN),
    replaced,
  };
}

/** Loads the row as it was stored, with `table_sessions` still called `sittings`. It can have some of its ids replaced, and more in its outbox. */
async function loadStoredRow(
  uuids: ReadonlyMap<string, string> = new Map(),
  added: ReadonlyArray<StoredOutboxItem> = [],
): Promise<void> {
  const { instance_id, state, sittings, pending_sit, outbox } = storedRow;
  const [stateJson, ...columns] = [
    state,
    sittings,
    pending_sit,
    [...outbox, ...added],
  ].map((column) =>
    [...uuids].reduce(
      (json, [id, uuid]) => json.replaceAll(id, uuid),
      JSON.stringify(column),
    ),
  );
  await runInDurableObject(tableNamed(MAIN_TABLE), async (_, { storage }) => {
    storage.sql.exec(
      "ALTER TABLE table_record RENAME COLUMN table_sessions TO sittings",
    );
    storage.sql.exec(
      `UPDATE table_record
       SET instance_id = ?, state = ?, sittings = ?, pending_sit = ?, outbox = ?`,
      instance_id,
      stateJson,
      ...columns,
    );
    await storage.deleteAlarm();
  });
  await evictDurableObject(tableNamed(MAIN_TABLE));
}

type Unsettled = {
  readonly pendingSit: string;
  readonly outbox: string;
  readonly players: string;
};

function unsettled(): Promise<Unsettled> {
  return runInDurableObject(tableNamed(MAIN_TABLE), (_, { storage }) =>
    storage.sql
      .exec<Unsettled>(
        `SELECT pending_sit AS pendingSit, outbox,
           (SELECT json_group_array(value ->> 'userId') FROM json_each(table_sessions)) AS players
         FROM table_record`,
      )
      .one(),
  );
}

/** Runs the loaded table's alarm, and waits until only the borrower is left of who it had. */
async function settle(borrowerId: string): Promise<void> {
  await runDurableObjectAlarm(tableNamed(MAIN_TABLE));
  await waitFor(async () => {
    expect(await unsettled()).toEqual({
      pendingSit: "null",
      outbox: "[]",
      players: JSON.stringify([borrowerId]),
    });
  });
}

function droppedLines(log: {
  readonly mock: { readonly calls: ReadonlyArray<ReadonlyArray<string>> };
}): ReadonlyArray<LogLine> {
  return log.mock.calls
    .map(([line]) => logLineSchema.parse(JSON.parse(line ?? "")))
    .filter(({ log: name }) => name === "outboxEntryDropped");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: LOADED_AT });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

afterAll(() => db.end());

test("a table with the same row pays players Postgres knows", async () => {
  vi.spyOn(console, "error").mockReturnValue();
  const { borrower, owed, settling, sittingDown, replaced } =
    await knownPlayers();

  await loadStoredRow(replaced);
  await settle(borrower.id);

  const { rows } = await db.query(
    `SELECT user_id AS id, ref, kind, balance_change_cents AS cents
     FROM ledger WHERE kind NOT IN ('grant', 'buyIn')
     ORDER BY kind, cents DESC`,
  );
  expect(rows).toEqual([
    { id: owed.id, ref: owed.ref, kind: "cashOut", cents: 100_000 },
    // Their 1000 bet and as much again, since their 20 stands and the dealer's 14 draws a 9.
    { id: settling.id, ref: settling.ref, kind: "cashOut", cents: 2000 },
    {
      id: settling.id,
      ref: settling.ref,
      kind: "earlyCashOut",
      cents: 99_000,
    },
    {
      id: sittingDown.id,
      ref: sittingDown.ref,
      kind: "refund",
      cents: 100_000,
    },
  ]);
});

test("a marker and a round stored with a sittingRef keep their table session", async () => {
  vi.spyOn(console, "error").mockReturnValue();
  const { borrower, replaced } = await knownPlayers();
  const markerKey = crypto.randomUUID();
  const instanceId = crypto.randomUUID();
  const sending = { attempts: 1, dueAt: 1_798_212_905_415 };

  await loadStoredRow(replaced, [
    {
      ...sending,
      entry: {
        kind: "marker",
        userId: borrower.id,
        tableId: "wallet",
        ref: markerKey,
        balanceChangeCents: 0,
        debtChangeCents: MARKER_CENTS,
        sittingRef: borrower.ref,
      },
    },
    {
      ...sending,
      entry: {
        kind: "round",
        ref: `${instanceId}:15`,
        tableId: MAIN_TABLE,
        endedAtSeconds: 1_798_212_900,
        summary: {},
        players: [
          {
            seat: 5,
            userId: borrower.id,
            sittingRef: borrower.ref,
            wageredCents: 1000,
            netCents: -1000,
          },
        ],
        outcome: "18",
        hands: [
          {
            seat: 5,
            hand: 0,
            betCents: 1000,
            netCents: -1000,
            result: "lose",
            isDoubled: false,
            isNatural: false,
            moves: "S",
            basicMoves: "S",
          },
        ],
        shoe: { cardsLeft: 52, hiLoCount: 0 },
      },
    },
  ]);
  await settle(borrower.id);

  const { rows } = await db.query(
    `SELECT
       (SELECT table_session_id FROM ledger WHERE user_id = $1 AND ref = $2) AS marker,
       (SELECT table_session_id FROM round_players
        JOIN rounds ON rounds.id = round_id
        JOIN tables ON tables.id = table_id
        WHERE instance_id = $3) AS round`,
    [borrower.id, markerKey, instanceId],
  );
  expect(rows).toEqual([{ marker: borrower.ref, round: borrower.ref }]);
});

test("a round stored without its details keeps its player's money", async () => {
  vi.spyOn(console, "error").mockReturnValue();
  const { borrower, replaced } = await knownPlayers();
  const instanceId = crypto.randomUUID();

  await loadStoredRow(replaced, [
    {
      attempts: 1,
      dueAt: 1_798_212_905_415,
      entry: {
        kind: "round",
        ref: `${instanceId}:15`,
        tableId: MAIN_TABLE,
        endedAtSeconds: 1_798_212_900,
        players: [
          {
            seat: 5,
            userId: borrower.id,
            tableSessionId: borrower.ref,
            wageredCents: 1000,
            netCents: -1000,
          },
        ],
        outcome: "18",
        shoe: { cardsLeft: 52, hiLoCount: 0 },
      },
    },
  ]);
  await settle(borrower.id);

  const { rows } = await db.query(
    `SELECT user_id AS id, wagered_cents AS wagered, net_cents AS net
     FROM round_players
     JOIN rounds ON rounds.id = round_id
     JOIN tables ON tables.id = table_id
     WHERE instance_id = $1`,
    [instanceId],
  );
  expect(rows).toEqual([{ id: borrower.id, wagered: 1000, net: -1000 }]);
});

describe("a table stored with players from before Postgres", () => {
  let dropped: ReadonlyArray<LogLine>;

  // Once, since the table goes on looking for where the player sitting down has been.
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: LOADED_AT });
    const log = vi.spyOn(console, "error").mockReturnValue();
    await loadStoredRow();
    await settle(BORROWER.id);
    dropped = droppedLines(log);
  });

  test("drops what Postgres can't take, and logs each once", () => {
    expect(
      dropped
        .map(({ kind }) => kind)
        .toSorted((one, other) => (one ?? "").localeCompare(other ?? "")),
    ).toEqual([
      "cashOut",
      // Paid as the alarm ended the round, after what the row had.
      "cashOut",
      "earlyCashOut",
      "marker",
      "round",
      "round",
    ]);
  });

  test("logs what each movement was worth", () => {
    expect(dropped).toContainEqual(
      expect.objectContaining({
        kind: "cashOut",
        user: OWED.id,
        balanceChangeCents: 100_000,
        debtChangeCents: 0,
      }),
    );
    expect(dropped).toContainEqual(
      expect.objectContaining({
        kind: "marker",
        user: BORROWER.id,
        balanceChangeCents: 0,
        debtChangeCents: MARKER_CENTS,
      }),
    );
  });

  test("doesn't lend again for a marker its row has", async () => {
    const result = await tableNamed(MAIN_TABLE).takeMarker(
      { userId: BORROWER.id, tableId: MAIN_TABLE, ref: BORROWER.ref },
      MARKER_KEY,
    );

    expect(result).toEqual({ ok: true, applied: false });
  });
});
