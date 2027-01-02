import type { Client } from "pg";
import { afterAll, afterEach, beforeEach, expect, test } from "vitest";

import {
  closeLobby,
  createLobby,
  listLobbies,
  placeInLobby,
  reportLobby,
  visitedLobbies,
  visitedLobbyTables,
  visitLobby,
  visitLobbyTable,
} from "./lobbies.ts";
import type {
  Closing,
  Hosting,
  LobbyListing,
  LobbyTableVisit,
  Placing,
} from "./lobbies.ts";
import { buyIn, refundBuyIn } from "../money.ts";
import type { LedgerTableSession } from "../money.ts";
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
/** A day before that, which is when a hosted lobby is lost. */
const HOSTED_LOST_BEFORE = new Date("2026-12-27T10:30:00Z");
const RUSH = 12;

const db = requestPool();

let userId: string;
let tableSessions: Array<LedgerTableSession> = [];

beforeEach(async () => {
  await db.query("DELETE FROM lobbies");
  userId = await withClient(insertUser);
});

afterEach(async () => {
  await endClients();
  // Or a later test's lobby with the same code would have their money in it.
  for (const tableSession of tableSessions) {
    await refundBuyIn(db, tableSession);
  }
  tableSessions = [];
});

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
    game: "roulette",
    number: 1,
    isListed: true,
    userId,
    now: NOW,
    ...changes,
  };
}

function hostingOf(changes: Partial<Hosting> = {}): Hosting {
  return {
    deployment: HERE,
    newCode: "HOSTED",
    hostId: userId,
    hostIp: "192.0.2.1",
    requestKey: crypto.randomUUID(),
    name: "Night Owls",
    games: ["blackjack", "blackjack"],
    freeSeats: FREE_SEATS,
    now: OPENED_AT,
    maxPerHostDay: 10,
    maxPerIpDay: 20,
    ...changes,
  };
}

function listingOf(changes: Partial<LobbyListing> = {}): LobbyListing {
  return {
    deployment: HERE,
    code: null,
    cap: 5,
    limit: 50,
    lostBefore: LOST_BEFORE,
    ...changes,
  };
}

function closingOf(changes: Partial<Closing> = {}): Closing {
  return {
    ...LIMITS,
    deployment: HERE,
    code: "QUIET2",
    emptySince: OPENED_AT,
    hostedEmptySince: OPENED_AT,
    ...changes,
  };
}

async function save(id: string): Promise<void> {
  await db.query(`UPDATE "user" SET "isAnonymous" = false WHERE "id" = $1`, [
    id,
  ]);
}

/** A hosted lobby whose object says it has this many people as it's made. */
async function hostLobby(
  code: string,
  people: number,
  changes: Partial<Hosting> = {},
): Promise<void> {
  await save(userId);
  const hosting = hostingOf({ newCode: code, ...changes });
  expect(await createLobby(db, hosting)).toEqual({ outcome: "made", code });
  await reportLobby(db, HERE, code, people, FREE_SEATS, hosting.now);
}

async function listedCodes(
  changes: Partial<LobbyListing> = {},
): Promise<ReadonlyArray<string>> {
  const lobbies = await listLobbies(db, listingOf(changes));
  return lobbies.map(({ code }) => code);
}

/** A player with their money at a table. */
async function playerAt(tableId: string): Promise<string> {
  const id = await withClient((client) => playerWith(client, 100));
  const tableSession = { userId: id, tableId, ref: crypto.randomUUID() };
  await buyIn(db, tableSession);
  tableSessions.push(tableSession);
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

async function holdHost(holder: Client): Promise<void> {
  await holder.query("SELECT pg_advisory_xact_lock(7, hashtext($1))", [userId]);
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

  expect(placed).toEqual({ code: "BUSY22", hasSeat: false, games: null });
});

test("a player goes back to the lobby with their money before a fuller one", async () => {
  await openLobby("QUIET2", 1);
  await openLobby("BUSY22", 3);
  const seated = await playerAt("QUIET2-roulette-1");

  const placed = await placeInLobby(db, placingOf({ userId: seated }));

  expect(placed).toEqual({ code: "QUIET2", hasSeat: true, games: null });
});

test("a lobby that turned a player away is skipped", async () => {
  await openLobby("QUIET2", 1);
  await openLobby("BUSY22", 2);

  const placed = await placeInLobby(db, placingOf({ refused: ["BUSY22"] }));

  expect(placed?.code).toBe("QUIET2");
});

test("a player who needs a new lobby gets none when its code is taken", async () => {
  await openLobby(NEW_CODE, 0, THERE);

  expect(await placeInLobby(db, placingOf())).toBeNull();
});

test("another deployment's lobby is never picked", async () => {
  await openLobby("THERE2", 1, THERE);

  const placed = await placeInLobby(db, placingOf());

  expect(placed?.code).toBe(NEW_CODE);
  expect(await lobbyPeople()).toEqual({ THERE2: 1, [NEW_CODE]: 1 });
});

test("another deployment's lobby can't be closed, reported or visited", async () => {
  await openLobby("QUIET2", 1, THERE);
  await openLobby("BUSY22", 1);

  expect(
    await closeLobby(db, closingOf({ code: "QUIET2", emptySince: NOW })),
  ).toBe(false);
  expect(await reportLobby(db, HERE, "QUIET2", 3, 3, NOW)).toBe(false);
  expect(await visitLobbyTable(db, visitOf())).toBe(false);
  expect(await visitLobby(db, HERE, "QUIET2", userId, NOW)).toBeNull();
  expect(await lobbyPeople()).toEqual({ QUIET2: 1, BUSY22: 1 });
});

test("an empty lobby closes, and the last one doesn't", async () => {
  await openLobby("QUIET2", 0);
  await openLobby("BUSY22", 0);

  expect(await closeLobby(db, closingOf())).toBe(true);
  expect(await closeLobby(db, closingOf({ code: "BUSY22" }))).toBe(false);
  expect(await lobbyPeople()).toEqual({ BUSY22: 0 });
});

test("a lobby someone was sent to after it emptied stays open", async () => {
  await openLobby("QUIET2", 0);
  await openLobby("BUSY22", 0);
  await placeInLobby(db, placingOf({ refused: ["BUSY22"] }));

  expect(await closeLobby(db, closingOf())).toBe(false);
});

test("a lobby someone asked for after it emptied stays open", async () => {
  await openLobby("QUIET2", 0);
  await openLobby("BUSY22", 0);
  await visitLobby(db, HERE, "QUIET2", userId, NOW);

  expect(await closeLobby(db, closingOf())).toBe(false);
});

test("a player who asks for a full lobby hears it's there and isn't counted", async () => {
  await openLobby("FULL22", 30);

  const visit = await visitLobby(db, HERE, "FULL22", userId, NOW);

  expect(visit).toEqual({ code: "FULL22", hasSeat: false, games: null });
  expect(await lobbyPeople()).toEqual({ FULL22: 30 });
});

test("a player who asks for a lobby has a seat there only by its own tables", async () => {
  await openLobby("QUIET2", 1);
  await openLobby("BUSY22", 1);
  const seated = await playerAt("QUIET2-roulette-1");

  const there = await visitLobby(db, HERE, "QUIET2", seated, NOW);
  const elsewhere = await visitLobby(db, HERE, "BUSY22", seated, NOW);

  expect([there?.hasSeat, elsewhere?.hasSeat]).toEqual([true, false]);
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
  await visitLobby(db, HERE, "OTHER2", userId, NOW);

  const lobbies = await visitedLobbies(db, HERE, userId);
  const tables = await visitedLobbyTables(db, HERE, userId);

  expect(lobbies.toSorted()).toEqual(["BUSY22", "OTHER2", "QUIET2"]);
  expect(tables.toSorted()).toEqual([
    "BUSY22-blackjack-1",
    "QUIET2-roulette-1",
  ]);
  expect(await visitedLobbies(db, THERE, userId)).toEqual([]);
  expect(await visitedLobbyTables(db, THERE, userId)).toEqual([]);
});

test("a guest can't host a lobby until they've saved their account", async () => {
  const hosting = hostingOf();

  expect(await createLobby(db, hosting)).toEqual({ outcome: "notSaved" });
  expect(await lobbyPeople()).toEqual({});

  await save(userId);
  expect(await createLobby(db, hosting)).toEqual({
    outcome: "made",
    code: "HOSTED",
  });
});

test("a request for a lobby sent again at once gets the first one, whatever code it draws", async () => {
  await save(userId);
  const hosting = hostingOf();

  const answers = await race(
    holdHost,
    ["AAAAAA", "BBBBBB", "CCCCCC"].map(
      (newCode) => (own) => createLobby(own, { ...hosting, newCode }),
    ),
  );

  expect(answers).toEqual([
    { outcome: "made", code: "AAAAAA" },
    { outcome: "repeat", code: "AAAAAA" },
    { outcome: "repeat", code: "AAAAAA" },
  ]);
  expect(await lobbyPeople()).toEqual({ AAAAAA: 0 });
});

test("a host past their limit is refused, and a taken code has to be drawn again", async () => {
  await hostLobby("HOSTED", 0);

  expect(await createLobby(db, hostingOf())).toEqual({ outcome: "codeTaken" });
  expect(
    await createLobby(db, hostingOf({ newCode: "MORE22", maxPerHostDay: 1 })),
  ).toEqual({ outcome: "tooManyLobbies" });
});

test("nobody is placed in a hosted lobby, even with every public one full", async () => {
  await hostLobby("HOSTED", 1);
  await openLobby("FULL22", LIMITS.fill);

  expect((await placeInLobby(db, placingOf()))?.code).toBe(NEW_CODE);
});

test("a player who asks for a hosted lobby hears its games", async () => {
  await hostLobby("HOSTED", 1);

  const visit = await visitLobby(db, HERE, "HOSTED", userId, NOW);

  expect(visit).toEqual({
    code: "HOSTED",
    hasSeat: false,
    games: ["blackjack", "blackjack"],
  });
});

test("a player with money in a hosted lobby goes back there", async () => {
  await hostLobby("HOSTED", 1);
  await openLobby("BUSY22", 2);
  const seated = await playerAt("HOSTED-blackjack-2");

  const placed = await placeInLobby(db, placingOf({ userId: seated }));

  expect(placed).toMatchObject({ code: "HOSTED", hasSeat: true });
});

test("a hosted lobby's free seats don't stop a public one opening", async () => {
  await hostLobby("HOSTED", 1);
  await openLobby("BUSY22", LIMITS.fill - 1);

  await placeInLobby(db, placingOf());

  expect(await lobbyPeople()).toEqual({
    HOSTED: 1,
    BUSY22: LIMITS.fill,
    [NEW_CODE]: 0,
  });
});

test("a hosted lobby's free seats don't let the last public one close", async () => {
  await hostLobby("HOSTED", 0);
  await openLobby("QUIET2", 0);

  expect(await closeLobby(db, closingOf())).toBe(false);
});

test("an empty hosted lobby closes with no public one open", async () => {
  await hostLobby("HOSTED", 0);

  expect(await closeLobby(db, closingOf({ code: "HOSTED" }))).toBe(true);
});

test("a hosted lobby gets its own time to be empty for, not a public one's", async () => {
  await hostLobby("HOSTED", 0);
  const dayAgo = new Date(OPENED_AT.getTime() - 1);

  const isClosed = await closeLobby(
    db,
    closingOf({ code: "HOSTED", emptySince: NOW, hostedEmptySince: dayAgo }),
  );

  expect(isClosed).toBe(false);
});

test("a hosted lobby quiet for over a day goes, unless someone has money there", async () => {
  const longAgo = new Date(HOSTED_LOST_BEFORE.getTime() - 1);
  await hostLobby("HOUR22", 0, { now: HOSTED_LOST_BEFORE });
  await hostLobby("LOST22", 0, { now: longAgo });
  await hostLobby("SAID22", 0, { now: longAgo });
  await hostLobby("SEAT22", 0, { now: longAgo });
  await reportLobby(db, HERE, "SAID22", 0, FREE_SEATS, HOSTED_LOST_BEFORE);
  await playerAt("SEAT22-blackjack-1");

  await placeInLobby(db, placingOf());

  expect(await lobbyPeople()).toEqual({
    HOUR22: 0,
    SAID22: 0,
    SEAT22: 0,
    [NEW_CODE]: 1,
  });
});

test.each([
  { table: "blackjack-2", game: "blackjack", number: 2, isThere: true },
  { table: "blackjack-3", game: "blackjack", number: 3, isThere: false },
  { table: "roulette-1", game: "roulette", number: 1, isThere: false },
] as const)(
  "a hosted lobby with two blackjack tables answers $isThere for $table",
  async ({ table, game, number, isThere }) => {
    await hostLobby("HOSTED", 1);
    const visit = visitOf({
      lobbyCode: "HOSTED",
      tableName: `HOSTED-${table}`,
      game,
      number,
      // The config's word, which counts only for a public lobby.
      isListed: !isThere,
    });

    expect(await visitLobbyTable(db, visit)).toBe(isThere);
  },
);

test("a player with money at a table a hosted lobby doesn't have can go there", async () => {
  await hostLobby("HOSTED", 1);
  const seated = await playerAt("HOSTED-roulette-1");

  const isThere = await visitLobbyTable(
    db,
    visitOf({
      lobbyCode: "HOSTED",
      tableName: "HOSTED-roulette-1",
      isListed: false,
      userId: seated,
    }),
  );

  expect(isThere).toBe(true);
});

test("the list says what a lobby has, and leaves out empty hosted ones and other deployments'", async () => {
  await hostLobby("HOSTED", 1);
  await hostLobby("EMPTY2", 0);
  await openLobby("QUIET2", 0);
  await openLobby("THERE2", 3, THERE);

  expect(await listLobbies(db, listingOf())).toEqual([
    {
      code: "HOSTED",
      name: "Night Owls",
      games: ["blackjack", "blackjack"],
      people: 1,
      freeSeats: FREE_SEATS,
      isFull: false,
    },
    {
      code: "QUIET2",
      name: null,
      games: null,
      people: 0,
      freeSeats: FREE_SEATS,
      isFull: false,
    },
  ]);
});

test("the list leaves out a public lobby closed by hand once it's empty", async () => {
  await openLobby("QUIET2", 0);
  await openLobby("BUSY22", 1);
  await db.query("UPDATE lobbies SET free_seats = 0");

  expect(await listedCodes()).toEqual(["BUSY22"]);
});

test("the list has the fullest with room first, then the newest, and full ones last", async () => {
  await openLobby("FULL22", 5);
  await openLobby("QUIET2", 1);
  await hostLobby("NEWER2", 1, { now: NOW });
  await openLobby("BUSY22", 4);

  expect(await listedCodes()).toEqual(["BUSY22", "NEWER2", "QUIET2", "FULL22"]);
  expect(await listedCodes({ limit: 3 })).not.toContain("FULL22");
});

test("a hosted lobby is listed only while its object is heard from", async () => {
  await hostLobby("LOST22", 1, { now: new Date(LOST_BEFORE.getTime() - 1) });
  await hostLobby("SAID22", 1, { now: LOST_BEFORE });
  await hostLobby("NEVER2", 1);
  await db.query("UPDATE lobbies SET reported_at = NULL WHERE code = 'NEVER2'");

  expect(await listedCodes()).toEqual(["SAID22"]);
});

test("a lobby is found by its code while it's empty, but not another deployment's", async () => {
  await hostLobby("EMPTY2", 0);
  await openLobby("QUIET2", 1);
  await openLobby("THERE2", 1, THERE);

  expect(await listedCodes({ code: "EMPTY2" })).toEqual(["EMPTY2"]);
  expect(await listedCodes({ code: "THERE2" })).toEqual([]);
});
