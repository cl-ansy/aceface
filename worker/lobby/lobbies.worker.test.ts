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

import {
  LOBBY_CLOSE_CODES,
  lobbyMessageSchema,
  STARTING_GRANT_CENTS,
} from "../../apiContract.ts";
import type { LobbyView } from "../../apiContract.ts";
import { deploymentId } from "./deployment.ts";
import {
  EMPTY_MS,
  HOSTED_EMPTY_MS,
  LOBBY_CAP,
  LOBBY_GAMES,
  LOBBY_LIMITS,
  LOOK_AGAIN_MS,
  LOST_MS,
} from "./lobbyConfig.ts";
import { LobbyObject } from "./lobbyObject.ts";
import { MAX_OFFERS } from "./lobbySocket.ts";
import {
  MAX_ATTACHED_PER_PLAYER,
  MAX_SOCKETS_PER_PLAYER,
  SILENT_MS,
} from "../playerSockets.ts";
import { requestPool } from "../postgres.ts";
import { RETRY_MS } from "../table/retries.ts";
import { TableObject } from "../table/tableObject.ts";
import {
  createGuest,
  ORIGIN,
  saveGuest,
  stubTurnstile,
  updateUser,
} from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { holdAnswer, setRealTimeout } from "../testing/holds.ts";
import {
  hostLobby,
  joinLobby,
  lobbyNamed,
  lobbyRows,
  peopleIn,
  readLobbies,
  requestAs,
  requestLobby,
  runLobbyAlarm,
  visitorOf,
} from "../testing/lobbies.ts";
import type { LobbyVisitor } from "../testing/lobbies.ts";
import { logged } from "../testing/logs.ts";
import {
  BET_CENTS,
  DEAL_LANDED_MS,
  isRetryWait,
  LOSING_SHOE,
  NAMES_READ,
  skipRetryWait,
  wallet,
} from "../testing/blackjackTable.ts";
import { failNextQuery } from "../testing/queries.ts";
import {
  joinRoulette,
  joinTable,
  stackTable,
  tableNamed,
} from "../testing/seats.ts";
import type { RoulettePlayer } from "../testing/seats.ts";
import { acceptSocket, ping, requestSocket } from "../testing/socket.ts";
import { waitFor } from "../testing/waitFor.ts";

const POLICY_VIOLATION = 1008;
/** Every guest's name, which ends in their number. */
const GUEST_NAME = /^Guest \d{4}$/;
/** A lobby with no object of its own. */
const OTHER = "SPARE2";
/** More people than another lobby in the test has, so the next player is sent there. */
const MOST_PEOPLE = 10;
/** More than two lobbies take before they're left to friends. */
const RUSH = 60;
/** The databases of every test file share 100 connections. */
const RUSH_AT_ONCE = 20;
const RUSH_LOBBIES = 3;
const ROULETTE_SEATS = 8;
/** Long enough for the leave, the outbox and the close, one alarm each. */
const TABLE_CLOSED_MS = 4000;
const REPORT = /UPDATE lobbies SET people/;

const db = requestPool();

afterAll(() => db.end());

const visitors: Array<LobbyVisitor> = [];
const players: Array<{
  readonly player: RoulettePlayer;
  readonly table: string;
}> = [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  vi.spyOn(console, "info").mockReturnValue();
  stubTurnstile(true);
  await db.query("DELETE FROM lobbies");
});

afterEach(async () => {
  await leaveLobbies(visitors.splice(0));
  for (const { player, table } of players.splice(0)) {
    player.act(1, { type: "leave" });
    await player.until("seatLeft");
    player.socket.close();
    await waitFor(async () => {
      expect(await tableNamed(table).isInUse()).toBe(false);
    });
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function join(
  cookie: string,
  code: string | null = null,
): Promise<LobbyVisitor> {
  const visitor = await joinLobby(cookie, code);
  visitors.push(visitor);
  return visitor;
}

async function newcomer(code: string | null = null): Promise<LobbyVisitor> {
  return join((await createGuest()).cookie, code);
}

/** The code the socket of a player who asks for this lobby is closed with. */
async function refusedFrom(code: string): Promise<number> {
  const { cookie } = await createGuest();
  const { closed } = acceptSocket(await requestLobby({ cookie }, code));
  return (await closed).code;
}

/** Closes everyone's sockets, and waits until their lobbies know. */
async function leaveLobbies(
  leaving: ReadonlyArray<LobbyVisitor>,
): Promise<void> {
  for (const { socket } of leaving) {
    socket.close();
  }
  for (const code of new Set(leaving.map((visitor) => visitor.code))) {
    await waitFor(async () => {
      expect(await peopleIn(code)).toEqual([]);
    });
  }
}

/** Someone the lobby is told of and Postgres isn't, for a lobby full of people. */
function strangerId(index: number): string {
  return `00000000-0000-4000-9000-${String(index).padStart(12, "0")}`;
}

/** A lobby with everyone it takes, one of whom is a guest. */
async function fullLobby(): Promise<LobbyVisitor> {
  const first = await newcomer();
  for (let index = 1; index < LOBBY_CAP; index += 1) {
    visitors.push(
      await visitorOf(await requestAs(strangerId(index), first.code)),
    );
  }
  return first;
}

async function sit(guest: Guest, table: string): Promise<RoulettePlayer> {
  const player = await joinRoulette(guest.cookie, table);
  players.push({ player, table });
  player.sit(1);
  await player.until("seatJoined");
  return player;
}

/** Who's in seat 1 at the lobby's roulette table, as a page is shown it. */
function seatOne({ tables }: LobbyView) {
  return tables
    .find(({ game }) => game === "roulette")
    ?.taken.find(({ seat }) => seat === 1);
}

function storedTables(code: string): Promise<ReadonlyArray<string>> {
  return runInDurableObject(lobbyNamed(code), (_, { storage }) =>
    storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE name = 'lobby_record'",
      )
      .toArray()
      .map(({ name }) => name),
  );
}

function alarmTime(code: string): Promise<number | null> {
  return runInDurableObject(lobbyNamed(code), (_, { storage }) =>
    storage.getAlarm(),
  );
}

/** Has Postgres list a lobby whose object has never started. */
async function openLobby(code: string, people = 0): Promise<void> {
  await db.query(
    `INSERT INTO lobbies
       (code, deployment, people, free_seats, opened_at, last_visit_at)
     VALUES ($1, $2, $3, $4, $5, $5)`,
    [code, deploymentId(), people, LOBBY_LIMITS.lowSeats, new Date()],
  );
}

/** A lobby everyone has left, with another open. */
async function emptied(): Promise<string> {
  const visitor = await newcomer();
  await openLobby(OTHER);
  await leaveLobbies([visitor]);
  return visitor.code;
}

async function codes(): Promise<ReadonlyArray<string>> {
  return (await lobbyRows()).map(({ code }) => code);
}

/** Waits until Postgres has this many people in the lobby. */
async function reported(code: string, people: number): Promise<void> {
  await waitFor(async () => {
    expect(await lobbyRows()).toContainEqual(
      expect.objectContaining({ code, people }),
    );
  });
}

describe("opening a lobby's socket", () => {
  test.each(["/lobby/", "/lobby/ABC234", "/lobby/ABC234/x/socket"])(
    "is not found at %s",
    async (path) => {
      const response = await exports.default.fetch(`${ORIGIN}${path}`, {
        headers: { upgrade: "websocket", origin: ORIGIN },
      });

      expect(response.status).toBe(404);
    },
  );

  test("needs a session", async () => {
    expect((await requestLobby()).status).toBe(401);
  });

  test("shows the player among who's here", async () => {
    const visitor = await newcomer();

    const { people } = await visitor.until((view) => view.people.length > 0);

    expect(people).toEqual([expect.stringMatching(GUEST_NAME)]);
  });

  test("lists the lobby's tables, which nobody has been to", async () => {
    const { code, received } = await newcomer();

    expect(JSON.parse(received[0] ?? "")).toMatchObject({
      tables: [
        { name: `${code}-blackjack-1`, phase: null, taken: [] },
        { name: `${code}-roulette-1`, phase: null, taken: [] },
      ],
    });
  });

  test("brings the next player to the same lobby", async () => {
    const { code } = await newcomer();

    expect((await newcomer()).code).toBe(code);
  });

  test("brings a player to the lobby they ask for", async () => {
    await newcomer();
    await openLobby("ASKED2");

    expect((await newcomer("asked2")).code).toBe("ASKED2");
  });

  test.each(["ZZZZZZ", "nonsense"])(
    "tells a player who asks for %s that it's not there",
    async (wanted) => {
      const { code } = await newcomer();
      await reported(code, 1);
      const before = await lobbyRows();

      expect(await refusedFrom(wanted)).toBe(LOBBY_CLOSE_CODES.closed);
      expect(await lobbyRows()).toEqual(before);
    },
  );

  test("opens no lobby for a player who asks for one that isn't there", async () => {
    await refusedFrom("ZZZZZZ");

    expect(await codes()).toEqual([]);
  });

  test("tells a player who asks for a lobby that has closed", async () => {
    const closed = await emptied();
    vi.advanceTimersByTime(EMPTY_MS);
    await runLobbyAlarm(closed);

    expect(await refusedFrom(closed)).toBe(LOBBY_CLOSE_CODES.closed);
    expect(await lobbyRows()).toMatchObject([{ code: OTHER, people: 0 }]);
  });

  test("is told to try later once enough lobbies are full", async () => {
    const { cookie } = await createGuest();
    const offers = vi
      .spyOn(LobbyObject.prototype, "fetch")
      .mockImplementation(() => new Response(null, { status: 409 }));

    const { status } = await requestLobby({ cookie });

    expect({ status, offers: offers.mock.calls.length }).toEqual({
      status: 503,
      offers: MAX_OFFERS,
    });
  });
});

test("a lobby that fails is an error to a player who asks for it, and never a refusal", async () => {
  vi.spyOn(console, "error").mockReturnValue();
  await openLobby(OTHER);
  const { cookie } = await createGuest();
  vi.spyOn(LobbyObject.prototype, "fetch").mockImplementation(() => {
    throw new Error("The lobby is down");
  });

  expect((await requestLobby({ cookie }, OTHER)).status).toBe(500);
});

describe("a lobby whose object fails", () => {
  beforeEach(async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const failing = vi
      .spyOn(LobbyObject.prototype, "fetch")
      .mockImplementation(() => {
        throw new Error("The lobby is down");
      });
    const { cookie } = await createGuest();
    for (let visit = 0; visit < LOBBY_LIMITS.fill; visit += 1) {
      expect((await requestLobby({ cookie })).status).toBe(500);
      // Or two lobbies opened at once would be in no order.
      vi.advanceTimersByTime(1);
    }
    failing.mockRestore();
  });

  test("has one other opened once it counts as full, and none for each visit", async () => {
    expect(await lobbyRows()).toMatchObject([
      { people: LOBBY_LIMITS.fill },
      { people: 0 },
    ]);
  });

  test("gets no more players once it counts as full", async () => {
    const [failed] = await codes();

    expect((await newcomer()).code).not.toBe(failed);
  });

  test("goes once nobody has heard from it for long enough", async () => {
    const [lost] = await codes();
    vi.advanceTimersByTime(LOST_MS + 1);
    await openLobby(OTHER, MOST_PEOPLE);

    await newcomer();

    expect(lost).toBeDefined();
    expect(await codes()).toEqual([OTHER]);
  });
});

test("a quiet lobby isn't lost while its alarm still reports", async () => {
  const { code } = await newcomer();
  vi.advanceTimersByTime(LOST_MS + 1);
  await runLobbyAlarm(code);
  await openLobby(OTHER, MOST_PEOPLE);

  await newcomer();

  expect(await codes()).toContain(code);
});

describe("a full lobby", () => {
  test("sends the next player who asked for none to another", async () => {
    const { code } = await fullLobby();

    const late = await newcomer();

    expect(late.code).not.toBe(code);
    expect(await peopleIn(code)).toHaveLength(LOBBY_CAP);
  });

  test("turns away a player who asks for it, who's counted nowhere", async () => {
    const { code } = await fullLobby();
    await reported(code, LOBBY_CAP);
    await openLobby(OTHER);
    const before = await lobbyRows();

    expect(await refusedFrom(code)).toBe(LOBBY_CLOSE_CODES.full);
    expect(await lobbyRows()).toEqual(before);
    expect(await peopleIn(code)).toHaveLength(LOBBY_CAP);
  });

  test("lets in a player with a seat there", async () => {
    const { code } = await newcomer();
    const seated = await createGuest();
    await sit(seated, `${code}-roulette-1`);
    for (let index = 1; index < LOBBY_CAP; index += 1) {
      visitors.push(await visitorOf(await requestAs(strangerId(index), code)));
    }

    expect((await join(seated.cookie)).code).toBe(code);
    expect(await peopleIn(code)).toHaveLength(LOBBY_CAP + 1);
  });

  test("lets in a player with a seat there who asks for it", async () => {
    const seated = await createGuest();
    const { code } = await fullLobby();
    await sit(seated, `${code}-roulette-1`);

    expect((await join(seated.cookie, code)).code).toBe(code);
  });

  test("lets a player open another tab", async () => {
    const { code } = await fullLobby();

    const { status, webSocket } = await requestAs(strangerId(1), code);
    webSocket?.accept();

    expect(status).toBe(101);
    webSocket?.close();
  });

  test("has Postgres forget a player it turned away", async () => {
    const { code } = await fullLobby();
    // Under what fills one, so Postgres picks it and only its object knows better.
    await db.query("UPDATE lobbies SET people = 1 WHERE code = $1", [code]);

    await newcomer();

    await reported(code, LOBBY_CAP);
  });
});

describe("a player's tabs", () => {
  test("are one person", async () => {
    const { cookie } = await createGuest();
    const { code } = await join(cookie);
    await join(cookie, code);
    await join(cookie, code);
    const other = await newcomer(code);

    const { people } = await other.until((view) => view.people.length > 1);

    expect(people).toHaveLength(2);
    await reported(code, 2);
  });

  test("make room for one more by closing the oldest", async () => {
    const { cookie } = await createGuest();
    const oldest = await join(cookie);
    for (let tab = 0; tab < MAX_SOCKETS_PER_PLAYER; tab += 1) {
      await join(cookie, oldest.code);
    }

    expect(await oldest.socket.closed).toEqual({
      code: LOBBY_CLOSE_CODES.replaced,
    });
  });
});

test("Postgres doesn't count a player again when they're refused another socket", async () => {
  const { cookie } = await createGuest();
  let code: string | null = null;
  for (let opened = 0; opened < MAX_ATTACHED_PER_PLAYER; opened += 1) {
    // A client that never answers a close, which leaves its socket attached.
    const visitor: LobbyVisitor = await visitorOf(
      await requestLobby({ cookie }, code),
      { allowHalfOpen: true },
    );
    visitors.push(visitor);
    code = visitor.code;
  }

  const { status } = await requestLobby({ cookie }, code);

  expect(status).toBe(429);
  await reported(code ?? "", 1);
});

test("a message from a page closes its socket", async () => {
  const { socket } = await newcomer();

  socket.send("hello");

  expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
});

test("a player who leaves is taken off the list", async () => {
  const leaver = await newcomer();
  const stayer = await newcomer(leaver.code);
  await stayer.until((view) => view.people.length === 2);

  leaver.socket.close();

  const { people } = await stayer.until((view) => view.people.length === 1);
  expect(people).toHaveLength(1);
});

test("a lobby evicted with its sockets open still counts them", async () => {
  const first = await newcomer();
  await first.until((view) => view.people.length === 1);
  await reported(first.code, 1);
  await evictDurableObject(lobbyNamed(first.code));

  await newcomer(first.code);

  const { people } = await first.until((view) => view.people.length !== 1);
  expect(people).toHaveLength(2);
});

test("a lobby stored before it could be closing still loads", async () => {
  const { code } = await newcomer();
  await runInDurableObject(lobbyNamed(code), (_, { storage }) => {
    storage.sql.exec("ALTER TABLE lobby_record DROP COLUMN is_closing");
  });
  await evictDurableObject(lobbyNamed(code));

  expect((await newcomer(code)).code).toBe(code);
});

test("a lobby whose sockets died reports nobody at its alarm", async () => {
  const { code } = await newcomer();
  await reported(code, 1);
  await evictDurableObject(lobbyNamed(code), { webSockets: "close" });

  await runLobbyAlarm(code);

  await reported(code, 0);
});

describe("at the alarm, a page", () => {
  test("that never pinged has its socket closed", async () => {
    const { code, socket } = await newcomer();
    vi.advanceTimersByTime(SILENT_MS + 1);

    await runLobbyAlarm(code);

    expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
  });

  test("that stopped pinging is taken off the list", async () => {
    const visitor = await newcomer();
    await reported(visitor.code, 1);
    await ping(visitor.socket);
    vi.advanceTimersByTime(2 * SILENT_MS);

    await runLobbyAlarm(visitor.code);

    await reported(visitor.code, 0);
  });

  test("that still pings stays, however long it's been there", async () => {
    // A ping's time is the real one, so it's the arrival that's moved.
    vi.setSystemTime(Date.now() - SILENT_MS - 1);
    const guest = await createGuest();
    const visitor = await join(guest.cookie);
    vi.advanceTimersByTime(SILENT_MS + 1);
    await ping(visitor.socket);

    await runLobbyAlarm(visitor.code);

    expect(await peopleIn(visitor.code)).toEqual([guest.id]);
  });
});

test("a lobby sets its alarm again as it wakes with none", async () => {
  const { code } = await newcomer();
  await runInDurableObject(lobbyNamed(code), (_, { storage }) =>
    storage.deleteAlarm(),
  );

  await evictDurableObject(lobbyNamed(code));

  expect(await alarmTime(code)).not.toBeNull();
});

test("a report that fails is sent again", async () => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const first = await newcomer();
  await reported(first.code, 1);
  failNextQuery(REPORT);
  await requestAs(strangerId(1), first.code)
    .then(visitorOf)
    .then((visitor) => {
      visitors.push(visitor);
    });
  await waitFor(() => {
    expect(logged(log)).toEqual([
      expect.objectContaining({ log: "lobbyUnreported", lobby: first.code }),
    ]);
  });
  const retryAt = await alarmTime(first.code);

  await runLobbyAlarm(first.code);

  expect(retryAt).toBeLessThanOrEqual(Date.now() + RETRY_MS);
  await reported(first.code, 2);
});

describe("an empty lobby", () => {
  test("closes once it's been empty for long enough", async () => {
    const code = await emptied();
    vi.advanceTimersByTime(EMPTY_MS);

    await runLobbyAlarm(code);

    expect(await codes()).toEqual([OTHER]);
  });

  test("has its alarm for then", async () => {
    const code = await emptied();

    expect(await alarmTime(code)).toBe(Date.now() + EMPTY_MS);
  });

  test("leaves nothing stored as it closes", async () => {
    const code = await emptied();
    vi.advanceTimersByTime(EMPTY_MS);

    await runLobbyAlarm(code);

    expect(await storedTables(code)).toEqual([]);
    expect(await alarmTime(code)).toBeNull();
  });

  test("stays until then", async () => {
    const code = await emptied();

    await runLobbyAlarm(code);

    expect(await codes()).toContain(code);
  });

  test("stays while it's the last one", async () => {
    const code = await emptied();
    await db.query("DELETE FROM lobbies WHERE code = $1", [OTHER]);
    vi.advanceTimersByTime(EMPTY_MS);

    await runLobbyAlarm(code);

    expect(await codes()).toEqual([code]);
  });

  test("closes though someone was sent there and never came", async () => {
    const code = await emptied();
    vi.advanceTimersByTime(EMPTY_MS / 2);
    await db.query("UPDATE lobbies SET last_visit_at = $1 WHERE code = $2", [
      new Date(),
      code,
    ]);
    vi.advanceTimersByTime(EMPTY_MS);

    await runLobbyAlarm(code);

    expect(await codes()).toEqual([OTHER]);
  });
});

test("a lobby Postgres no longer has closes its sockets", async () => {
  const { code, socket } = await newcomer();
  await db.query("DELETE FROM lobbies");

  await runLobbyAlarm(code);

  expect(await socket.closed).toEqual({ code: LOBBY_CLOSE_CODES.closed });
  expect(await storedTables(code)).toEqual([]);
});

describe("a lobby's table", () => {
  let guest: Guest;
  let watcher: LobbyVisitor;
  let table: string;

  beforeEach(async () => {
    guest = await createGuest();
    watcher = await newcomer();
    table = `${watcher.code}-roulette-1`;
  });

  test("shows who sits down, by name", async () => {
    await sit(guest, table);

    const view = await watcher.until((next) => seatOne(next) !== undefined);

    expect(seatOne(view)).toEqual({
      seat: 1,
      name: expect.stringMatching(GUEST_NAME),
      betCents: 0,
    });
  });

  test("shows a player who isn't in the lobby only in their seat", async () => {
    await sit(guest, table);

    const { people } = await watcher.until(
      (view) => seatOne(view) !== undefined,
    );

    expect(people).toHaveLength(1);
  });

  test("shows what they bet", async () => {
    const player = await sit(guest, table);

    player.act(1, { type: "setBets", bets: { red: 1000, black: 500 } });

    const view = await watcher.until(
      (next) => (seatOne(next)?.betCents ?? 0) > 0,
    );
    expect(seatOne(view)?.betCents).toBe(1500);
  });

  test("has a seat fewer for Postgres to send players to", async () => {
    const [before] = await lobbyRows();

    await sit(guest, table);

    await waitFor(async () => {
      const [after] = await lobbyRows();
      expect(after?.freeSeats).toBe((before?.freeSeats ?? 0) - 1);
    });
  });

  test("is shown to a player who arrives later", async () => {
    await sit(guest, table);
    await watcher.until((view) => seatOne(view) !== undefined);

    const late = await newcomer(watcher.code);

    expect(
      seatOne(lobbyMessageSchema.parse(JSON.parse(late.received[0] ?? ""))),
    ).toBeDefined();
  });

  test("tells again when the lobby missed it", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(LobbyObject.prototype, "tableChanged").mockImplementationOnce(
      () => {
        throw new Error("The lobby is down");
      },
    );
    skipRetryWait();

    await sit(guest, table);

    await watcher.until((view) => seatOne(view) !== undefined);
    expect(logged(log)).toEqual([
      expect.objectContaining({ log: "lobbyUntold", table }),
    ]);
  });

  test("waits once to tell again, however much changes meanwhile", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(LobbyObject.prototype, "tableChanged").mockImplementation(() => {
      throw new Error("The lobby is down");
    });
    const waits = vi.spyOn(globalThis, "setTimeout");
    const ended = vi.spyOn(globalThis, "clearTimeout");

    const player = await sit(guest, table);
    for (const red of [100, 200, 300]) {
      const failed = log.mock.calls.length;
      player.act(1, { type: "setBets", bets: { red } });
      await waitFor(() => {
        expect(log.mock.calls.length).toBeGreaterThan(failed);
      });
    }

    const stopped = new Set(ended.mock.calls.map(([timer]) => timer));
    const waiting = waits.mock.results.filter(
      ({ value }, call) =>
        waits.mock.calls[call]?.[1] === RETRY_MS && !stopped.has(value),
    );
    expect(waiting).toHaveLength(1);
  });

  test("is asked again at the lobby's alarm", async () => {
    await sit(guest, table);
    await watcher.until((view) => seatOne(view) !== undefined);
    await lobbyNamed(watcher.code).tableChanged(table, {
      phase: "stale",
      taken: [{ seat: 1, userId: guest.id, betCents: 999 }],
    });
    await watcher.until((view) => seatOne(view)?.betCents === 999);

    await runLobbyAlarm(watcher.code);

    const view = await watcher.until((next) => seatOne(next)?.betCents === 0);
    expect(seatOne(view)).toBeDefined();
  });

  test("isn't there for a game or a number the lobby doesn't have", async () => {
    const { status } = await requestSocket(
      { cookie: guest.cookie },
      `${watcher.code}-roulette-2`,
    );

    expect(status).toBe(404);
  });

  test("isn't there once the lobby is gone", async () => {
    await db.query("DELETE FROM lobbies");

    const { status } = await requestSocket({ cookie: guest.cookie }, table);

    expect(status).toBe(404);
  });

  test("keeps the lobby open while someone is seated", async () => {
    await openLobby(OTHER);
    const { socket } = await sit(guest, table);
    await watcher.until((view) => seatOne(view) !== undefined);
    await leaveLobbies([watcher]);
    vi.advanceTimersByTime(EMPTY_MS);
    await ping(socket);

    await runLobbyAlarm(watcher.code);

    expect(await codes()).toContain(watcher.code);
  });

  test("lets the lobby close though a viewer there went quiet", async () => {
    await openLobby(OTHER);
    await joinRoulette(guest.cookie, table);
    // The lobby asks only the tables it has heard from.
    await watcher.until(({ tables }) =>
      tables.some(({ name, phase }) => name === table && phase !== null),
    );
    await leaveLobbies([watcher]);
    vi.advanceTimersByTime(Math.max(EMPTY_MS, SILENT_MS) + 1);

    await runLobbyAlarm(watcher.code);

    expect(await codes()).toEqual([OTHER]);
  });

  describe("whose lobby never heard that someone sat down", () => {
    beforeEach(async () => {
      await openLobby(OTHER);
      vi.spyOn(console, "error").mockReturnValue();
      const deaf = vi
        .spyOn(LobbyObject.prototype, "tableChanged")
        .mockImplementation(() => {
          throw new Error("The lobby is down");
        });
      // The table's next try dies with its object, and would keep it from evicting.
      vi.spyOn(globalThis, "setTimeout").mockImplementation((run, ms) =>
        isRetryWait(ms) ? setRealTimeout(() => {}, 0) : setRealTimeout(run, ms),
      );
      const player = await joinRoulette(guest.cookie, table);
      player.sit(1);
      await player.until("seatJoined");
      player.socket.close();
      await player.socket.closed;
      await evictDurableObject(tableNamed(table));
      deaf.mockRestore();
      await leaveLobbies([watcher]);
      vi.advanceTimersByTime(EMPTY_MS);
      await runLobbyAlarm(watcher.code);
    });

    test("is still there for them to come back to", async () => {
      const back = await joinRoulette(guest.cookie, table);
      players.push({ player: back, table });

      expect(await codes()).toContain(watcher.code);
    });

    test("lets the lobby close once it has given up the seat they never came back to", async () => {
      const idle = await runInDurableObject(
        tableNamed(table),
        (_, { storage }) => storage.getAlarm(),
      );
      vi.setSystemTime(idle ?? 0);
      await runDurableObjectAlarm(tableNamed(table));
      await waitFor(async () => {
        expect(await tableNamed(table).isInUse()).toBe(false);
      });

      await runLobbyAlarm(watcher.code);

      expect(await codes()).toEqual([OTHER]);
    });
  });

  test("brings its player back to the lobby", async () => {
    await openLobby(OTHER);
    await db.query("UPDATE lobbies SET people = $1 WHERE code = $2", [
      LOBBY_LIMITS.fill - 1,
      OTHER,
    ]);
    await sit(guest, table);

    expect((await join(guest.cookie)).code).toBe(watcher.code);
  });
});

describe("a lobby closed with a hand in play", () => {
  let guest: Guest;
  let watcher: LobbyVisitor;
  let player: Awaited<ReturnType<typeof joinTable>>;
  let table: string;

  beforeEach(async () => {
    guest = await createGuest();
    watcher = await newcomer();
    table = `${watcher.code}-blackjack-1`;
    await stackTable(LOSING_SHOE, tableNamed(table));
    player = await joinTable(guest.cookie, table);
    player.sit(3);
    await player.until("seatJoined");
    player.act(3, { type: "bet", amountCents: BET_CENTS });
    await player.until("turnStarted");
    await lobbyNamed(watcher.code).close();
  });

  afterEach(() => {
    player.socket.close();
  });

  /** Plays the hand out and runs the table's alarms until it has closed. */
  async function tableClosed(): Promise<void> {
    vi.advanceTimersByTime(DEAL_LANDED_MS);
    player.act(3, { type: "stand" });
    await player.until("roundEnded");
    await waitFor(
      async () => {
        vi.advanceTimersByTime(RETRY_MS);
        await runDurableObjectAlarm(tableNamed(table));
        expect((await tableNamed(table).report()).standing).toBe("closed");
      },
      { timeout: TABLE_CLOSED_MS },
    );
  }

  test("turns away a newcomer who asks for it", async () => {
    expect(await refusedFrom(watcher.code)).toBe(LOBBY_CLOSE_CODES.closed);
  });

  test("is still closing when its object starts again", async () => {
    await evictDurableObject(lobbyNamed(watcher.code));

    expect(await refusedFrom(watcher.code)).toBe(LOBBY_CLOSE_CODES.closed);
  });

  test("has a newcomer with no code placed elsewhere", async () => {
    expect((await newcomer()).code).not.toBe(watcher.code);
  });

  test("pays the player once the hand is over", async () => {
    await tableClosed();

    expect(await wallet(guest)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS - BET_CENTS,
      tableId: null,
    });
  });

  test("tells everyone in it that it closed", async () => {
    const seated = await join(guest.cookie, watcher.code);

    await tableClosed();

    for (const { socket } of [watcher, seated]) {
      expect(await socket.closed).toEqual({ code: LOBBY_CLOSE_CODES.closed });
    }
  });
});

test("no message a page gets holds a player's id", async () => {
  const guests = [await createGuest(), await createGuest()] as const;
  const watcher = await join(guests[0].cookie);
  await sit(guests[1], `${watcher.code}-roulette-1`);
  await join(guests[1].cookie, watcher.code);

  await watcher.until(
    (view) => seatOne(view) !== undefined && view.people.length === 2,
  );

  const received = watcher.received.join();
  for (const { id } of guests) {
    expect(received).not.toContain(id);
  }
});

test("a player who picks a username has it in their lobby at once", async () => {
  const guest = await createGuest();
  await saveGuest(guest, `${guest.id}@example.com`);
  const watcher = await newcomer();
  await join(guest.cookie, watcher.code);
  await watcher.until((view) => view.people.length === 2);

  await updateUser(guest, { username: "night owl" });

  const { people } = await watcher.until((view) =>
    view.people.includes("night owl"),
  );
  expect(people).toHaveLength(2);
});

test("a username picked while the lobby reads names is read too", async () => {
  const guest = await createGuest();
  await saveGuest(guest, `${guest.id}@example.com`);
  const watcher = await newcomer();
  await join(guest.cookie, watcher.code);
  await watcher.until((view) => view.people.length === 2);
  const oldNames = holdAnswer(NAMES_READ);
  await newcomer(watcher.code);
  await oldNames.held();
  const renamed = vi.spyOn(LobbyObject.prototype, "renamed");
  await updateUser(guest, { username: "late owl" });
  await waitFor(() => {
    expect(renamed).toHaveBeenCalled();
  });

  oldNames.release();

  const { people } = await watcher.until((view) =>
    view.people.includes("late owl"),
  );
  expect(people).toHaveLength(3);
});

describe("a hosted lobby", () => {
  let host: Guest;
  let code: string;

  beforeEach(async () => {
    host = await createGuest();
    await saveGuest(host, `${host.id}@example.com`);
    code = await hostLobby(host, ["roulette", "roulette"], "Night Owls");
  });

  /** The tables the lobby says it has, as someone arrives. */
  async function tablesOnArrival(): Promise<ReadonlyArray<string>> {
    const { received } = await newcomer(code);
    const { tables } = lobbyMessageSchema.parse(JSON.parse(received[0] ?? ""));
    return tables.map(({ name }) => name);
  }

  /** Leaves the lobby empty, with Postgres knowing it. */
  async function comeAndGo(): Promise<void> {
    const visitor = await newcomer(code);
    await reported(code, 1);
    await leaveLobbies([visitor]);
    await reported(code, 0);
  }

  async function listedCodes(): Promise<ReadonlyArray<string>> {
    return (await readLobbies(host.cookie)).map((lobby) => lobby.code);
  }

  test("lists the tables it was made with as a player arrives", async () => {
    expect(await tablesOnArrival()).toEqual([
      `${code}-roulette-1`,
      `${code}-roulette-2`,
    ]);
  });

  test("still has its tables once its object has been evicted", async () => {
    await comeAndGo();
    await evictDurableObject(lobbyNamed(code));

    // Straight to the object, with no word of its tables.
    const visitor = await visitorOf(await requestAs(strangerId(1), code));
    visitors.push(visitor);

    expect(JSON.parse(visitor.received[0] ?? "")).toMatchObject({
      tables: [{ name: `${code}-roulette-1` }, { name: `${code}-roulette-2` }],
    });
  });

  test("takes no newcomer who didn't ask for it", async () => {
    await newcomer(code);

    expect((await newcomer()).code).not.toBe(code);
  });

  test("takes a guest who asks for it, who can sit there", async () => {
    const guest = await createGuest();
    const visitor = await join(guest.cookie, code);

    await sit(guest, `${code}-roulette-2`);

    const { tables } = await visitor.until((view) =>
      view.tables.some(({ taken }) => taken.length > 0),
    );
    expect(tables[1]?.taken).toHaveLength(1);
  });

  test("has no table it wasn't made with", async () => {
    const { status } = await requestSocket(
      { cookie: host.cookie },
      `${code}-blackjack-1`,
    );

    expect(status).toBe(404);
  });

  test("stays while it's been empty for as long as a public one can be", async () => {
    await comeAndGo();
    vi.advanceTimersByTime(EMPTY_MS);

    await runLobbyAlarm(code);

    expect(await codes()).toContain(code);
  });

  test("looks again while it's empty, and says it's still there", async () => {
    await comeAndGo();
    const looksAt = await alarmTime(code);
    vi.advanceTimersByTime(LOOK_AGAIN_MS);

    await runLobbyAlarm(code);

    const { rows } = await db.query(
      "SELECT reported_at FROM lobbies WHERE code = $1",
      [code],
    );
    expect(looksAt).toBeLessThanOrEqual(Date.now());
    expect(rows).toEqual([{ reported_at: new Date() }]);
  });

  test("closes once it's been empty for a day", async () => {
    await comeAndGo();
    vi.advanceTimersByTime(HOSTED_EMPTY_MS);

    await runLobbyAlarm(code);

    expect(await codes()).not.toContain(code);
    expect(await storedTables(code)).toEqual([]);
  });

  describe("that has only heard from a table", () => {
    beforeEach(async () => {
      await sit(await createGuest(), `${code}-roulette-1`);
      await reported(code, 0);
    });

    test("has its tables as soon as someone arrives", async () => {
      expect(await tablesOnArrival()).toEqual([
        `${code}-roulette-1`,
        `${code}-roulette-2`,
      ]);
    });

    test("stays while it's been empty for as long as a public one can be", async () => {
      vi.spyOn(TableObject.prototype, "isInUse").mockReturnValue(false);
      vi.advanceTimersByTime(EMPTY_MS);

      await runLobbyAlarm(code);

      vi.mocked(TableObject.prototype.isInUse).mockRestore();
      expect(await codes()).toContain(code);
    });
  });

  test("is listed while someone is in it", async () => {
    await newcomer(code);
    await reported(code, 1);

    expect(await readLobbies(host.cookie)).toContainEqual({
      code,
      name: "Night Owls",
      games: ["roulette", "roulette"],
      people: 1,
      freeSeats: 2 * ROULETTE_SEATS,
      isFull: false,
    });
  });

  test("isn't listed once they've left", async () => {
    await comeAndGo();

    expect(await listedCodes()).not.toContain(code);
  });

  test("isn't listed for someone who never got there", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(LobbyObject.prototype, "fetch").mockImplementation(() => {
      throw new Error("The lobby is down");
    });

    await requestLobby({ cookie: host.cookie }, code);

    expect(await listedCodes()).not.toContain(code);
  });

  describe("that Postgres hasn't heard from for a long while", () => {
    beforeEach(async () => {
      await newcomer(code);
      await reported(code, 1);
      await db.query("UPDATE lobbies SET reported_at = $1 WHERE code = $2", [
        new Date(Date.now() - LOST_MS - 1),
        code,
      ]);
    });

    test("isn't listed", async () => {
      expect(await listedCodes()).not.toContain(code);
    });

    test("is listed once its alarm has reported, with nothing changed", async () => {
      await runLobbyAlarm(code);

      expect(await listedCodes()).toContain(code);
    });
  });

  test("is found by its code in any case while it's empty", async () => {
    const found = await readLobbies(host.cookie, code.toLowerCase());

    expect(found).toMatchObject([{ code, people: 0 }]);
  });
});

describe("the list of lobbies", () => {
  test("has a public lobby's tables and no name for it", async () => {
    const { cookie } = await createGuest();
    const { code } = await join(cookie);

    expect(await readLobbies(cookie)).toMatchObject([
      { code, name: null, games: LOBBY_GAMES },
    ]);
  });

  test.each(["ZZZZZZ", "nonsense", ""])(
    "has none for the code %j",
    async (code) => {
      const { cookie } = await createGuest();
      await join(cookie);

      expect(await readLobbies(cookie, code)).toEqual([]);
    },
  );

  test("holds nobody's name or id", async () => {
    const host = await createGuest();
    await saveGuest(host, `${host.id}@example.com`);
    const code = await hostLobby(host, ["roulette"]);
    const visitor = await join(host.cookie, code);
    const { people } = await visitor.until((view) => view.people.length > 0);
    await sit(host, `${code}-roulette-1`);
    await reported(code, 1);

    const list = JSON.stringify(await readLobbies(host.cookie));

    expect(list).toContain(code);
    expect(list).not.toContain(host.id);
    expect(list).not.toContain(people[0]);
  });
});

describe("a rush of players", () => {
  let codesPlaced: ReadonlySet<string>;

  beforeEach(async () => {
    for (let arrived = 0; arrived < RUSH; arrived += RUSH_AT_ONCE) {
      await Promise.all(Array.from({ length: RUSH_AT_ONCE }, () => newcomer()));
    }
    codesPlaced = new Set(visitors.map(({ code }) => code));
  });

  test("each get in to a lobby under its cap", async () => {
    const counts = await Promise.all(
      [...codesPlaced].map(async (code) => (await peopleIn(code)).length),
    );

    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(RUSH);
    expect(Math.max(...counts)).toBeLessThanOrEqual(LOBBY_CAP);
    expect(counts.length).toBeGreaterThanOrEqual(RUSH_LOBBIES);
  });

  test("leave one lobby open behind them, which takes the next player", async () => {
    await leaveLobbies(visitors);
    vi.advanceTimersByTime(EMPTY_MS);
    for (const code of codesPlaced) {
      await runLobbyAlarm(code);
    }

    const left = await codes();
    expect(left).toHaveLength(1);
    expect(left).toContain((await newcomer()).code);
  });
});
