import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import { buyIn, openWallet } from "../d1Money.ts";
import { mainTable } from "../testing/seats.ts";
import storedRow from "../testing/storedRow.json";

// A row as a table stored it while D1 refused its money. It stands for the
// tables already out there, so a change to a column never regenerates it.

/** Has a seat, and a marker D1 hasn't heard of. */
const BORROWER = {
  id: "5LekVNnl7AHtJHycS4bm9ARRi9DsuRo7",
  ref: "f5190053-4f85-42eb-92c2-db9bdf6b8607",
};
/** Left between rounds, and D1 doesn't have their `cashOut`. */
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
const ROUND_REF = "696b6268-65ca-4822-a879-079d0e5cf712:15";

/**
 * After every time in the row. It's far off so workerd, which has the real
 * clock, never runs an alarm set from it. The row's own times have passed, so
 * workerd may run the restored alarm before the test does, and a second run
 * is harmless.
 */
const LOADED_AT = Date.UTC(2100, 0, 1);

async function openPlayer({ id, ref }: typeof OWED): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
     VALUES (?1, 'Guest', ?1, 0, 0, 0)`,
  )
    .bind(id)
    .run();
  await openWallet(env.DB, id);
  await buyIn(env.DB, { userId: id, tableId: "main", ref });
}

async function loadStoredRow(): Promise<void> {
  const { instance_id, state, sittings, pending_sit, outbox } = storedRow;
  await runInDurableObject(mainTable(), async (_, { storage }) => {
    storage.sql.exec(
      `UPDATE table_record
       SET instance_id = ?, state = ?, sittings = ?, pending_sit = ?, outbox = ?`,
      instance_id,
      ...[state, sittings, pending_sit, outbox].map((column) =>
        JSON.stringify(column),
      ),
    );
    await storage.deleteAlarm();
  });
  await evictDurableObject(mainTable());
}

type Unsettled = {
  readonly pendingSit: string;
  readonly outbox: string;
  readonly players: string;
};

function unsettled(): Promise<Unsettled> {
  return runInDurableObject(mainTable(), (_, { storage }) =>
    storage.sql
      .exec<Unsettled>(
        `SELECT pending_sit AS pendingSit, outbox,
           (SELECT json_group_array(value ->> 'userId') FROM json_each(sittings)) AS players
         FROM table_record`,
      )
      .one(),
  );
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: LOADED_AT });
  for (const player of [BORROWER, OWED, SETTLING, SITTING_DOWN]) {
    await openPlayer(player);
  }
  await loadStoredRow();
  await runDurableObjectAlarm(mainTable());
  await vi.waitFor(async () => {
    expect(await unsettled()).toEqual({
      pendingSit: "null",
      outbox: "[]",
      players: JSON.stringify([BORROWER.id]),
    });
  });
});

afterAll(() => {
  vi.useRealTimers();
});

test("a stored table pays and lends what its row says", async () => {
  const { results } = await env.DB.prepare(
    `SELECT user_id AS id, ref, kind, balance_change_cents AS cents, debt_change_cents AS debtCents
     FROM ledger WHERE kind NOT IN ('grant', 'buyIn') ORDER BY kind, cents DESC`,
  ).all();

  expect(results).toEqual([
    { ...OWED, kind: "cashOut", cents: 100_000, debtCents: 0 },
    // Their 1000 bet and as much again, since their 20 stands and the dealer's 14 draws a 9.
    { ...SETTLING, kind: "cashOut", cents: 2000, debtCents: 0 },
    { ...SETTLING, kind: "earlyCashOut", cents: 99_000, debtCents: 0 },
    {
      id: BORROWER.id,
      ref: MARKER_KEY,
      kind: "marker",
      cents: 0,
      debtCents: 100_000,
    },
    { ...SITTING_DOWN, kind: "refund", cents: 100_000, debtCents: 0 },
  ]);
});

test("a stored table records the round its row has", async () => {
  const round = await env.DB.prepare(
    `SELECT table_id AS tableId, game, ended_at AS endedAt, seat, user_id AS userId, net_cents AS netCents
     FROM rounds JOIN round_players ON round_id = rounds.id WHERE rounds.id = ?1`,
  )
    .bind(ROUND_REF)
    .first();

  expect(round).toEqual({
    tableId: "main",
    game: "blackjack",
    endedAt: 1_798_212_900,
    seat: 5,
    userId: BORROWER.id,
    netCents: -1000,
  });
});

test("a stored table doesn't lend again for a marker its row has", async () => {
  const result = await mainTable().takeMarker(
    { userId: BORROWER.id, tableId: "main", ref: BORROWER.ref },
    MARKER_KEY,
  );

  expect(result).toEqual({ ok: true, applied: false });
});
