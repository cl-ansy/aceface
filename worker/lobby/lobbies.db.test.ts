import type { Client } from "pg";
import { afterAll, afterEach, beforeEach, expect, test } from "vitest";

import {
  closeLobby,
  placeInLobby,
  reportLobby,
  visitedLobbies,
  visitedLobbyTables,
  visitLobbyTable,
} from "./lobbies.ts";
import type { LobbyTableVisit, Placing } from "./lobbies.ts";
import { buyIn } from "../money.ts";
import { requestPool, withClient } from "../postgres.ts";
import { insertUser, playerWith } from "../testing/postgresPlayers.ts";
import { endClients, race } from "../testing/postgresRaces.ts";

const HERE = "here";
const THERE = "there";
const NEW_CODE = "NEW222";
const FREE_SEATS = 10;
const LIMITS = { fill: 4, lowSeats: 5 };
const OPENED_AT = new Date("2026-12-28T11:00:00Z");
const LOST_BEFORE = new Date("2026-12-28T10:30:00Z");
const NOW = new Date("2026-12-28T12:00:00Z");
const RUSH = 12;

const db = requestPool();

let userId: string;

beforeEach(async () => {
  await db.query("DELETE FROM lobbies");
  userId = await withClient(insertUser);
});

afterEach(endClients);

afterAll(() => db.end());

async function openLobby(
  code: string,
  people: number,
  deployment = HERE,
): Promise<void> {
  await db.query(
    `INSERT INTO lobbies
       (code, deployment, people, free_seats, opened_at, last_visit_at)
     VALUES ($1, $2, $3, $4, $5, $5)`,
    [code, deployment, people, FREE_SEATS, OPENED_AT],
  );
}

function placingOf(changes: Partial<Placing> = {}): Placing {
  return {
    ...LIMITS,
    deployment: HERE,
    userId,
    wanted: null,
    refused: [],
    newCode: NEW_CODE,
    newFreeSeats: FREE_SEATS,
    lostBefore: LOST_BEFORE,
    now: NOW,
    ...changes,
  };
}

function visitOf(changes: Partial<LobbyTableVisit> = {}): LobbyTableVisit {
  return {
    deployment: HERE,
    lobbyCode: "QUIET2",
    tableName: "QUIET2-roulette-1",
    isListed: true,
    userId,
    now: NOW,
    ...changes,
  };
}

/** A player with their money at a table. */
async function playerAt(tableId: string): Promise<string> {
  const id = await withClient((client) => playerWith(client, 100));
  await buyIn(db, { userId: id, tableId, ref: crypto.randomUUID() });
  return id;
}

async function lobbyPeople(): Promise<Record<string, number>> {
  const { rows } = await db.query<{ code: string; people: number }>(
    "SELECT code, people FROM lobbies",
  );
  return Object.fromEntries(rows.map(({ code, people }) => [code, people]));
}

async function holdLobbies(holder: Client): Promise<void> {
  await holder.query("SELECT pg_advisory_xact_lock(6, hashtext($1))", [HERE]);
}

test("a rush of players fills one lobby after another and opens no more than it needs", async () => {
  const players = await withClient(async (client) => {
    const ids: Array<string> = [];
    for (let count = 0; count < RUSH; count += 1) {
      ids.push(await insertUser(client));
    }
    return ids;
  });

  const placements = await race(
    holdLobbies,
    players.map(
      (id, index) => (own) =>
        placeInLobby(own, placingOf({ userId: id, newCode: `NEW${index}` })),
    ),
  );

  const sent = Map.groupBy(placements, (placed) => placed?.code);
  expect([...sent.values()].map(({ length }) => length)).toEqual([4, 4, 4]);
  const people = Object.values(await lobbyPeople());
  // The one with nobody in it is for whoever comes next.
  expect(people.toSorted((one, other) => one - other)).toEqual([0, 4, 4, 4]);
});

test("a player goes to the fullest lobby with room", async () => {
  await openLobby("QUIET2", 1);
  await openLobby("BUSY22", 3);
  await openLobby("FULL22", 4);

  const placed = await placeInLobby(db, placingOf());

  expect(placed).toEqual({ code: "BUSY22", hasSeat: false });
});

test("a player goes back to the lobby with their money before a fuller one", async () => {
  await openLobby("QUIET2", 1);
  await openLobby("BUSY22", 3);
  const seated = await playerAt("QUIET2-roulette-1");

  const placed = await placeInLobby(db, placingOf({ userId: seated }));

  expect(placed).toEqual({ code: "QUIET2", hasSeat: true });
});

test("a player gets the full lobby they asked for before the one with their money", async () => {
  await openLobby("QUIET2", 1);
  await openLobby("FULL22", 30);
  const seated = await playerAt("QUIET2-roulette-1");

  const placed = await placeInLobby(
    db,
    placingOf({ userId: seated, wanted: "FULL22" }),
  );

  expect(placed).toEqual({ code: "FULL22", hasSeat: false });
});

test("a lobby that turned a player away is skipped, even the one they asked for", async () => {
  await openLobby("QUIET2", 1);
  await openLobby("BUSY22", 2);
  await openLobby("FULL22", 4);

  const placed = await placeInLobby(
    db,
    placingOf({ wanted: "FULL22", refused: ["FULL22", "BUSY22"] }),
  );

  expect(placed?.code).toBe("QUIET2");
});

test("a player who needs a new lobby gets none when its code is taken", async () => {
  await openLobby(NEW_CODE, 0, THERE);

  expect(await placeInLobby(db, placingOf())).toBeNull();
});

test("another deployment's lobby is never picked, even when it's asked for", async () => {
  await openLobby("THERE2", 1, THERE);

  const placed = await placeInLobby(db, placingOf({ wanted: "THERE2" }));

  expect(placed?.code).toBe(NEW_CODE);
  expect(await lobbyPeople()).toEqual({ THERE2: 1, [NEW_CODE]: 1 });
});

test("another deployment's lobby can't be closed, reported or visited", async () => {
  await openLobby("QUIET2", 1, THERE);
  await openLobby("BUSY22", 1);

  expect(await closeLobby(db, HERE, "QUIET2", NOW, LIMITS)).toBe(false);
  expect(await reportLobby(db, HERE, "QUIET2", 3, 3, NOW)).toBe(false);
  expect(await visitLobbyTable(db, visitOf())).toBe(false);
  expect(await lobbyPeople()).toEqual({ QUIET2: 1, BUSY22: 1 });
});

test("an empty lobby closes, and the last one doesn't", async () => {
  await openLobby("QUIET2", 0);
  await openLobby("BUSY22", 0);

  expect(await closeLobby(db, HERE, "QUIET2", OPENED_AT, LIMITS)).toBe(true);
  expect(await closeLobby(db, HERE, "BUSY22", OPENED_AT, LIMITS)).toBe(false);
  expect(await lobbyPeople()).toEqual({ BUSY22: 0 });
});

test("a lobby someone was sent to after it emptied stays open", async () => {
  await openLobby("QUIET2", 0);
  await openLobby("BUSY22", 0);
  await placeInLobby(db, placingOf({ wanted: "QUIET2" }));

  expect(await closeLobby(db, HERE, "QUIET2", OPENED_AT, LIMITS)).toBe(false);
});

test("a report replaces a lobby's counts, and says when the lobby is gone", async () => {
  await openLobby("QUIET2", 1);

  expect(await reportLobby(db, HERE, "QUIET2", 3, 7, NOW)).toBe(true);
  expect(await reportLobby(db, HERE, "GONE22", 3, 7, NOW)).toBe(false);
  const { rows } = await db.query("SELECT people, free_seats FROM lobbies");
  expect(rows).toEqual([{ people: 3, free_seats: 7 }]);
});

test("a lobby nobody has heard from goes, and one that reported since stays", async () => {
  await openLobby("BUSY22", 3);
  await openLobby("LOST22", 1);
  await openLobby("QUIET2", 1);
  await reportLobby(db, HERE, "QUIET2", 1, FREE_SEATS, NOW);

  await placeInLobby(db, placingOf({ lostBefore: NOW }));

  expect(await lobbyPeople()).toEqual({ BUSY22: 4, QUIET2: 1 });
});

test("a table out of the config opens only for a player with money there", async () => {
  await openLobby("QUIET2", 1);
  const seated = await playerAt("QUIET2-roulette-1");

  expect(await visitLobbyTable(db, visitOf({ isListed: false }))).toBe(false);
  expect(
    await visitLobbyTable(db, visitOf({ isListed: false, userId: seated })),
  ).toBe(true);
  expect(await visitLobbyTable(db, visitOf())).toBe(true);
});

test("a player's lobbies are those they were sent to and those whose tables they opened", async () => {
  await openLobby("QUIET2", 1);
  await openLobby("BUSY22", 2);
  await openLobby("OTHER2", 0);
  await placeInLobby(db, placingOf());
  await visitLobbyTable(
    db,
    visitOf({ lobbyCode: "BUSY22", tableName: "BUSY22-blackjack-1" }),
  );
  await visitLobbyTable(db, visitOf());

  const lobbies = await visitedLobbies(db, HERE, userId);
  const tables = await visitedLobbyTables(db, HERE, userId);

  expect(lobbies.toSorted()).toEqual(["BUSY22", "QUIET2"]);
  expect(tables.toSorted()).toEqual([
    "BUSY22-blackjack-1",
    "QUIET2-roulette-1",
  ]);
  expect(await visitedLobbies(db, THERE, userId)).toEqual([]);
  expect(await visitedLobbyTables(db, THERE, userId)).toEqual([]);
});
