import type { CardName } from "@aceface/engine";
import type { SeatNumber } from "@aceface/engine/blackjack";
import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  buyIn,
  openWallet,
  payoutEntry,
  STARTING_GRANT_CENTS,
} from "./money.ts";
import { sendEntries } from "./outbox.ts";
import { createTable } from "./tableCodes.ts";
import { tableName } from "./tables.ts";
import { createGuest, ORIGIN, stubTurnstile } from "./testing/guest.ts";
import type { Guest } from "./testing/guest.ts";
import { runBeforeWrite } from "./testing/interleave.ts";
import { joinTable, stackTable, tableNamed } from "./testing/seats.ts";
import type { TablePlayer } from "./testing/seats.ts";
import { requestSocket } from "./testing/socket.ts";

const BET_CENTS = 1000;
/** Longer than any deal takes to land, and shorter than a turn. */
const DEAL_LANDED_MS = 10_000;
// Seat 3 gets 20. The dealer shows 6 with a 10 under it and busts on the 9.
const WINNING_SHOE: ReadonlyArray<CardName> = ["ST", "D6", "HT", "CT", "C9"];
// Seat 3 gets 11, stands, and loses to the dealer's 9, 7 and 2.
const LOSING_SHOE: ReadonlyArray<CardName> = ["H5", "S9", "D6", "C7", "H2"];
/** Looks like a code, and no test makes it. */
const UNKNOWN_CODE = "ZZZZZZ";

const db = env.DB;

let owner: Guest;
let code: string;
let players: Array<{ readonly player: TablePlayer; readonly table: string }> =
  [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  vi.spyOn(console, "info").mockReturnValue();
  stubTurnstile(true);
  await stackTable([]);
  owner = await createGuest();
  await openWallet(db, owner.id);
  code = await newTable();
});

afterEach(async () => {
  const tables = new Set(players.map(({ table }) => table));
  for (const { player } of players) {
    player.socket.close();
  }
  players = [];
  for (const table of tables) {
    await socketsGone(table);
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function newTable(): Promise<string> {
  const made = await createTable(db, owner.id, crypto.randomUUID(), new Date());
  if (made === null) {
    throw new Error("The owner is past a limit");
  }
  return made;
}

async function join(guest: Guest, table = code): Promise<TablePlayer> {
  const player = await joinTable(guest.cookie, table);
  players.push({ player, table: tableName(table) ?? table });
  return player;
}

async function sit(
  guest: Guest,
  table = code,
  seat: SeatNumber = 3,
): Promise<TablePlayer> {
  const player = await join(guest, table);
  player.sit(seat);
  await player.until("seatJoined");
  return player;
}

async function socketsGone(table: string): Promise<void> {
  await vi.waitFor(async () => {
    const attached = await runInDurableObject(
      tableNamed(table),
      (_, state) => state.getWebSockets().length,
    );
    expect(attached).toBe(0);
  });
}

async function openSittings(guest: Guest): Promise<ReadonlyArray<string>> {
  const { results } = await db
    .prepare("SELECT table_id AS tableId FROM open_sittings WHERE user_id = ?1")
    .bind(guest.id)
    .all<{ tableId: string }>();
  return results.map(({ tableId }) => tableId);
}

describe("a table's socket", () => {
  test("is not found for a code nobody made", async () => {
    const response = await requestSocket(
      { cookie: owner.cookie },
      UNKNOWN_CODE,
    );

    expect(response.status).toBe(404);
  });

  test("starts no object for a code nobody made", async () => {
    const getByName = vi.spyOn(exports.TableObject, "getByName");

    await requestSocket({ cookie: owner.cookie }, UNKNOWN_CODE);

    expect(getByName).not.toHaveBeenCalled();
  });

  test("reaches one table by its code in either case", async () => {
    const upper = await join(owner, code);
    const lower = await join(await createGuest(), code.toLowerCase());

    lower.sit(3);

    expect((await upper.until("seatJoined")).view.seats[3]).toBeDefined();
  });

  test("opens a table with the standard rules", async () => {
    await join(owner);

    const rules = await Promise.all(
      [code, await newTable()].map((table) =>
        runInDurableObject(
          tableNamed(table),
          (_, { storage }) =>
            storage.sql
              .exec<{ deckCount: number }>(
                "SELECT json_extract(state, '$.rules.deckCount') AS deckCount FROM table_record",
              )
              .one().deckCount,
        ),
      ),
    );
    expect(rules).toEqual([6, 6]);
  });
});

test("two tables play a round at once and settle to the wallets", async () => {
  const other = await newTable();
  const [winner, loser] = [owner, await createGuest()];
  await stackTable(WINNING_SHOE, tableNamed(code));
  await stackTable(LOSING_SHOE, tableNamed(other));
  const seats = await Promise.all([sit(winner, code), sit(loser, other)]);

  for (const seat of seats) {
    seat.act(3, { type: "bet", amountCents: BET_CENTS });
  }
  await Promise.all(seats.map((seat) => seat.until("turnStarted")));
  vi.advanceTimersByTime(DEAL_LANDED_MS);
  for (const seat of seats) {
    seat.act(3, { type: "stand" });
  }
  await Promise.all(seats.map((seat) => seat.until("roundEnded")));
  for (const seat of seats) {
    seat.act(3, { type: "leave" });
  }

  await vi.waitFor(async () => {
    expect(await openWallet(db, winner.id)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
      tableId: null,
    });
    expect(await openWallet(db, loser.id)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS - BET_CENTS,
      tableId: null,
    });
  });
});

describe("a sit while the player's money is at another table", () => {
  test("is refused as an unsettled hand", async () => {
    await sit(owner, "main");
    const player = await join(owner);

    player.sit(3);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "handUnsettled",
    });
  });

  test("is refused as busy when the other buy-in comes first", async () => {
    const player = await join(owner);
    runBeforeWrite(/'buyIn', -balance_cents/, async () => {
      await buyIn(db, { userId: owner.id, tableId: "main", ref: "first" });
    });

    player.sit(3);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "tableBusy",
    });
  });

  test("moves no money and leaves no sitting when the other buy-in comes first", async () => {
    const player = await join(owner);
    const first = { userId: owner.id, tableId: "main", ref: "first" };
    // Left a hand there, so there's money in the wallet for a buy-in to take.
    runBeforeWrite(/'buyIn', -balance_cents/, async () => {
      await buyIn(db, first);
      await sendEntries(db, [payoutEntry(first, "earlyCashOut", 600)]);
    });

    player.sit(3);
    await player.next();

    expect(await openWallet(db, owner.id)).toMatchObject({ balanceCents: 600 });
    expect(await openSittings(owner)).toEqual(["main"]);
  });
});

describe("a page open at another table", () => {
  test("hears of a buy-in", async () => {
    const page = await join(owner);
    await page.nextWallet();

    await sit(owner, "main");

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: 0,
      tableId: "main",
    });
  });

  test("hears of a cash-out", async () => {
    const page = await join(owner, "main");
    await page.nextWallet();
    const player = await sit(owner);
    await page.nextWallet();

    player.act(3, { type: "leave" });

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
      tableId: null,
    });
  });

  test("hears of a wallet a route changed", async () => {
    const page = await join(owner);
    await page.nextWallet();

    await exports.default.fetch(`${ORIGIN}/api/wallet/bankruptcies`, {
      method: "POST",
      headers: { cookie: owner.cookie, origin: ORIGIN },
    });

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
    });
  });
});
