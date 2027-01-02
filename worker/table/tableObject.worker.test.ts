import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { z } from "zod";

import { tableSocketPath } from "../../apiContract.ts";
import {
  MAX_ATTACHED_PER_PLAYER,
  MAX_SOCKETS_PER_PLAYER,
  SILENT_MS,
  USER_ID_HEADER,
} from "../playerSockets.ts";
import {
  MAX_MESSAGE_BYTES,
  MAX_MESSAGES_PER_WINDOW,
  MAX_VIEWERS,
  RATE_WINDOW_MS,
  SOCKET_REPLACED,
  TABLE_FULL,
} from "./tableObject.ts";
import { createGuest, ORIGIN, stubTurnstile } from "../testing/guest.ts";
import { blackjackTable, stackTable } from "../testing/seats.ts";
import { acceptSocket, ping, requestSocket } from "../testing/socket.ts";
import type { TestSocket } from "../testing/socket.ts";
import { LOBBY_BLACKJACK, openTestLobby } from "../testing/testLobby.ts";
import { waitFor } from "../testing/waitFor.ts";

const POLICY_VIOLATION = 1008;
const MESSAGE_TOO_BIG = 1009;
/** A client that never answers a close. */
const HALF_OPEN = { allowHalfOpen: true };

const sockets: Array<TestSocket> = [];
const unanswered: Array<Response> = [];

const SOMEONE = "00000000-0000-4000-8000-00000000000a";
const SOMEONE_ELSE = "00000000-0000-4000-8000-00000000000b";
const OTHER = "00000000-0000-4000-8000-00000000000c";
const LATE = "00000000-0000-4000-8000-00000000000d";
const PLAYER = "00000000-0000-4000-8000-00000000000e";
const BUSY = "00000000-0000-4000-8000-00000000000f";

function viewerId(index: number): string {
  return `00000000-0000-4000-9000-${String(index).padStart(12, "0")}`;
}

beforeAll(openTestLobby);

beforeEach(() => {
  stubTurnstile(true);
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) {
    socket.close();
  }
  for (const response of unanswered.splice(0)) {
    acceptSocket(response).close();
  }
  // The in-process client hears no close event for its own close, so ask the table.
  await waitFor(async () => {
    expect(await attachments()).toEqual([]);
  });
  // Forgets how much each player has sent.
  await evictDurableObject(blackjackTable());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Goes straight to the table, past the session check, as whoever the Worker says. */
function requestAs(userId: string): Promise<Response> {
  return blackjackTable().fetch(
    `${ORIGIN}${tableSocketPath(LOBBY_BLACKJACK)}`,
    {
      headers: { upgrade: "websocket", [USER_ID_HEADER]: userId },
    },
  );
}

async function connect(
  userId = SOMEONE,
  options?: { readonly allowHalfOpen: boolean },
): Promise<TestSocket> {
  const socket = acceptSocket(await requestAs(userId), options);
  sockets.push(socket);
  return socket;
}

/** Has the table keep another time as when the player's socket opened, or none. A ping's time is the real one, so it's the arrival that's moved. */
async function moveArrival(userId: string, openedAt?: number): Promise<void> {
  await runInDurableObject(blackjackTable(), (_, state) => {
    for (const socket of state.getWebSockets()) {
      const kept = z.looseObject({}).parse(socket.deserializeAttachment());
      if (kept["userId"] === userId) {
        socket.serializeAttachment({ ...kept, openedAt });
      }
    }
  });
}

/** The snapshot and the names, which come at once while nobody's seated. */
async function readGreeting(socket: TestSocket): Promise<void> {
  await socket.next();
  await socket.next();
}

/** A socket the table has closed whose client hasn't answered, so the table still lists it. */
async function leaveClosing(userId: string): Promise<void> {
  const response = await requestAs(userId);
  unanswered.push(response);
  await runInDurableObject(blackjackTable(), (_, state) => {
    const newest = state
      .getWebSockets()
      .toSorted((one, other) => orderOf(other) - orderOf(one))[0];
    newest?.close();
    expect(newest?.readyState).toBe(WebSocket.CLOSING);
  });
}

function orderOf(socket: WebSocket): number {
  return z.object({ order: z.number() }).parse(socket.deserializeAttachment())
    .order;
}

async function openTabs(count: number): Promise<Array<TestSocket>> {
  const tabs = [];
  for (let tab = 0; tab < count; tab += 1) {
    tabs.push(await connect());
  }
  return tabs;
}

/** Puts a player in the stored table and wakes it, with their sockets gone. */
async function storeTableSession(
  userId: string,
  status: string,
): Promise<void> {
  await runInDurableObject(blackjackTable(), (_, state) => {
    state.storage.sql.exec(
      "UPDATE table_record SET table_sessions = ?",
      JSON.stringify([{ ref: "a", seat: 3, userId, status, owedCents: 0 }]),
    );
  });
  await evictDurableObject(blackjackTable());
}

/** What the table keeps with each socket it lists, as JSON. */
function attachments(): Promise<Array<string>> {
  return runInDurableObject(blackjackTable(), (_, state) =>
    state
      .getWebSockets()
      .map((socket) => JSON.stringify(socket.deserializeAttachment())),
  );
}

function openCount(): Promise<number> {
  return runInDurableObject(
    blackjackTable(),
    (_, state) =>
      state
        .getWebSockets()
        .filter(({ readyState }) => readyState === WebSocket.OPEN).length,
  );
}

function storedTable(): Promise<Array<Record<string, SqlStorageValue>>> {
  return runInDurableObject(blackjackTable(), (_, state) =>
    state.storage.sql.exec("SELECT * FROM table_record").toArray(),
  );
}

describe("opening a table's socket", () => {
  test("a name with no table is not found", async () => {
    const response = await requestSocket({}, "nowhere");

    expect(response.status).toBe(404);
  });

  test("another origin is refused", async () => {
    const response = await requestSocket({ origin: "https://example.com" });

    expect(response.status).toBe(403);
  });

  test("no origin is refused", async () => {
    const response = await exports.default.fetch(
      `${ORIGIN}${tableSocketPath(LOBBY_BLACKJACK)}`,
      { headers: { upgrade: "websocket" } },
    );

    expect(response.status).toBe(403);
  });

  test("no session is refused", async () => {
    const response = await requestSocket();

    expect(response.status).toBe(401);
  });

  test("a guest with no seat gets a snapshot with none of their own", async () => {
    const { cookie } = await createGuest();

    const socket = acceptSocket(await requestSocket({ cookie }));
    sockets.push(socket);

    expect(JSON.parse(await socket.next())).toMatchObject({
      kind: "snapshot",
      view: { phase: "waiting", you: null },
    });
  });

  test("a session that signed out is refused at once", async () => {
    const { cookie } = await createGuest();
    await exports.default.fetch(`${ORIGIN}/api/auth/sign-out`, {
      method: "POST",
      headers: { cookie, origin: ORIGIN },
    });

    const response = await requestSocket({ cookie });

    unanswered.push(...(response.webSocket === null ? [] : [response]));
    expect(response.status).toBe(401);
  });

  test("the user is the session's, whatever the client's headers say", async () => {
    const { id, cookie } = await createGuest();

    const socket = acceptSocket(
      await requestSocket({ cookie, [USER_ID_HEADER]: SOMEONE_ELSE }),
    );
    sockets.push(socket);

    expect(await attachments()).toEqual([
      expect.stringContaining(JSON.stringify({ userId: id }).slice(1, -1)),
    ]);
  });
});

describe("a player's sockets", () => {
  test("make room for one more by closing the oldest", async () => {
    const [oldest] = await openTabs(MAX_SOCKETS_PER_PLAYER);

    await connect();

    expect(await oldest?.closed).toEqual({ code: SOCKET_REPLACED });
    expect(await openCount()).toBe(MAX_SOCKETS_PER_PLAYER);
  });

  test("still close oldest first after the table wakes", async () => {
    const [first, second] = await openTabs(MAX_SOCKETS_PER_PLAYER);
    await evictDurableObject(blackjackTable());

    await connect();
    await connect();

    expect(await first?.closed).toEqual({ code: SOCKET_REPLACED });
    expect(await second?.closed).toEqual({ code: SOCKET_REPLACED });
    expect(await openCount()).toBe(MAX_SOCKETS_PER_PLAYER);
  });

  test("don't count one that's closing", async () => {
    await openTabs(MAX_SOCKETS_PER_PLAYER - 1);
    await leaveClosing(SOMEONE);

    await connect();

    expect(await openCount()).toBe(MAX_SOCKETS_PER_PLAYER);
  });
});

async function fillAttached(userId: string): Promise<void> {
  for (let opened = 0; opened < MAX_ATTACHED_PER_PLAYER; opened += 1) {
    await connect(userId, HALF_OPEN);
  }
}

describe("a player who never answers a close", () => {
  test("is refused once they have too many sockets", async () => {
    await fillAttached(SOMEONE);

    const { status, webSocket } = await requestAs(SOMEONE);

    expect({ status, webSocket }).toEqual({ status: 429, webSocket: null });
    expect(await attachments()).toHaveLength(MAX_ATTACHED_PER_PLAYER);
  });

  test("is still refused after the table wakes", async () => {
    await fillAttached(SOMEONE);
    await evictDurableObject(blackjackTable());

    expect((await requestAs(SOMEONE)).status).toBe(429);
  });

  test("doesn't keep anyone else out", async () => {
    await fillAttached(SOMEONE);

    const other = await connect(OTHER);

    expect(JSON.parse(await other.next())).toMatchObject({ kind: "snapshot" });
  });

  test("gets back in once one of their sockets is gone", async () => {
    await fillAttached(SOMEONE);
    sockets[0]?.close();
    await waitFor(async () => {
      expect(await attachments()).toHaveLength(MAX_ATTACHED_PER_PLAYER - 1);
    });

    const back = await connect(SOMEONE);

    expect(JSON.parse(await back.next())).toMatchObject({ kind: "snapshot" });
  });
});

describe("a table with all its viewers", () => {
  beforeEach(async () => {
    await stackTable([]);
    // One at a time, with their names read, since each has the table connect to a Postgres that takes 100 at once from every test file together.
    for (let viewer = 0; viewer < MAX_VIEWERS; viewer += 1) {
      await readGreeting(await connect(viewerId(viewer)));
    }
  });

  test("tells one more that it's full", async () => {
    const late = await connect(LATE);

    expect(await late.closed).toEqual({ code: TABLE_FULL });
    expect(await openCount()).toBe(MAX_VIEWERS);
  });

  test("says so in a message, ahead of the close", async () => {
    const late = await connect(LATE);

    expect(JSON.parse(await late.next())).toEqual({ kind: "tableFull" });
  });

  test("refuses one it keeps turning away who never answers", async () => {
    for (let turned = 0; turned < MAX_ATTACHED_PER_PLAYER; turned += 1) {
      const late = await connect(LATE, HALF_OPEN);
      expect(await late.closed).toEqual({ code: TABLE_FULL });
    }

    expect((await requestAs(LATE)).status).toBe(429);
  });

  test("is still full after it wakes", async () => {
    await evictDurableObject(blackjackTable());

    const late = await connect(LATE);

    expect(await late.closed).toEqual({ code: TABLE_FULL });
  });

  test.each(["seated", "settling"])(
    "lets a %s player back in",
    async (status) => {
      await storeTableSession(PLAYER, status);

      const player = await connect(PLAYER);

      expect(JSON.parse(await player.next())).toMatchObject({
        kind: "snapshot",
      });
    },
  );

  test("turns away a player whose hand is over", async () => {
    await storeTableSession(PLAYER, "owed");

    const player = await connect(PLAYER);

    expect(await player.closed).toEqual({ code: TABLE_FULL });
  });

  test("lets a viewer open another tab", async () => {
    const tab = await connect(viewerId(0));

    expect(JSON.parse(await tab.next())).toMatchObject({ kind: "snapshot" });
  });

  test("doesn't count a viewer whose socket is closing", async () => {
    sockets[0]?.close();
    await waitFor(async () => {
      expect(await openCount()).toBe(MAX_VIEWERS - 1);
    });
    await leaveClosing(viewerId(0));

    const late = await connect(LATE);

    expect(JSON.parse(await late.next())).toMatchObject({ kind: "snapshot" });
  });

  test("takes one more once a viewer has gone quiet", async () => {
    await moveArrival(viewerId(0), Date.now() - SILENT_MS - 1);

    const late = await connect(LATE);

    expect(JSON.parse(await late.next())).toMatchObject({ kind: "snapshot" });
  });

  test("takes one more once a viewer goes", async () => {
    sockets[0]?.close();
    await waitFor(async () => {
      expect(await openCount()).toBe(MAX_VIEWERS - 1);
    });

    const late = await connect(LATE);

    expect(JSON.parse(await late.next())).toMatchObject({ kind: "snapshot" });
  });
});

describe("as someone else arrives, a viewer", () => {
  test("who still pings stays, however long they've been there", async () => {
    const viewer = await connect(SOMEONE);
    await moveArrival(SOMEONE, Date.now() - SILENT_MS - 1);
    await ping(viewer);

    await connect(OTHER);

    expect(await openCount()).toBe(2);
  });

  test("who never pinged and has no arrival kept is closed", async () => {
    const viewer = await connect(SOMEONE);
    await moveArrival(SOMEONE);

    await connect(OTHER);

    expect(await viewer.closed).toEqual({ code: POLICY_VIOLATION });
  });
});

test("a report that closes the last quiet socket starts the cleanup's wait", async () => {
  await connect(SOMEONE, HALF_OPEN);
  await moveArrival(SOMEONE, Date.now() - SILENT_MS - 1);

  await blackjackTable().report();

  const vacatedAt = await runInDurableObject(
    blackjackTable(),
    (_, { storage }) =>
      storage.sql.exec("SELECT vacated_at FROM table_record").one()[
        "vacated_at"
      ],
  );
  expect(vacatedAt).not.toBeNull();
});

describe("a table's socket", () => {
  test("answers the client's close", async () => {
    const socket = await connect(SOMEONE, HALF_OPEN);

    socket.close(1000, "bye");

    expect(await socket.closed).toEqual({ code: 1000 });
  });

  test("answers a close that has no code", async () => {
    const socket = await connect(SOMEONE, HALF_OPEN);

    socket.close();

    expect(await socket.closed).toEqual({ code: 1005 });
  });

  test("answers a ping", async () => {
    const socket = await connect();
    await readGreeting(socket);

    socket.send("ping");

    expect(await socket.next()).toBe("pong");
  });

  test("closes on a message over the size cap", async () => {
    const socket = await connect();

    socket.send("é".repeat(MAX_MESSAGE_BYTES / 2 + 1));

    expect(await socket.closed).toEqual({ code: MESSAGE_TOO_BIG });
  });

  test("closes on more messages than its window allows", async () => {
    vi.spyOn(console, "info").mockReturnValue();
    const socket = await connect();

    for (let sent = 0; sent <= MAX_MESSAGES_PER_WINDOW; sent += 1) {
      socket.send("{}");
    }

    expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
  });

  test("counts a player's messages over all their sockets", async () => {
    const first = await connect();
    await fillWindow(first);
    first.close();

    const second = await connect();
    second.send("{}");

    expect(await second.closed).toEqual({ code: POLICY_VIOLATION });
  });

  test("doesn't count one player's messages against another", async () => {
    vi.spyOn(console, "info").mockReturnValue();
    const busy = await connect(BUSY);
    for (let sent = 0; sent <= MAX_MESSAGES_PER_WINDOW; sent += 1) {
      busy.send("{}");
    }
    await busy.closed;
    const socket = await connect();
    await readGreeting(socket);

    socket.send("{}");
    socket.send("ping");

    expect(await socket.next()).toBe("pong");
  });

  test("stays open through as many messages as its window allows", async () => {
    const socket = await connect();

    await fillWindow(socket);

    expect(await openCount()).toBe(1);
  });

  test("counts afresh once its window is over", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    const socket = await connect();
    await fillWindow(socket);
    vi.advanceTimersByTime(RATE_WINDOW_MS);

    await fillWindow(socket);

    expect(await openCount()).toBe(1);
  });

  test.each(["not json", '{"type":"shuffle"}', new ArrayBuffer(1)])(
    "logs a message it can't read: %s",
    async (message) => {
      const log = vi.spyOn(console, "info").mockReturnValue();
      const socket = await connect();

      socket.send(message);

      await waitFor(() => {
        expect(log).toHaveBeenCalledWith(
          JSON.stringify({
            log: "invalidMessage",
            table: LOBBY_BLACKJACK,
            user: SOMEONE,
          }),
        );
      });
    },
  );
});

/** Sends all a window allows, and waits until the table has read them. */
async function fillWindow(socket: TestSocket): Promise<void> {
  const log = vi.spyOn(console, "info").mockReturnValue();
  log.mockClear();
  for (let sent = 0; sent < MAX_MESSAGES_PER_WINDOW; sent += 1) {
    socket.send("{}");
  }
  await waitFor(() => {
    expect(log).toHaveBeenCalledTimes(MAX_MESSAGES_PER_WINDOW);
  });
}

/** Sends one more message and says whether the table acted on it. */
async function isHeard(socket: TestSocket): Promise<boolean> {
  const log = vi.spyOn(console, "info").mockReturnValue();
  log.mockClear();
  socket.send("not json");
  // Handled after it, so the table has had its chance.
  const other = await connect(OTHER);
  await other.next();
  other.send("not json either");
  await waitFor(() => {
    expect(log).toHaveBeenCalled();
  });
  return log.mock.calls.some(([line]) => String(line).includes(SOMEONE));
}

describe("a socket the table has closed", () => {
  test("isn't heard after a message that's too big", async () => {
    const socket = await connect(SOMEONE, HALF_OPEN);
    socket.send("x".repeat(MAX_MESSAGE_BYTES + 1));
    await socket.closed;

    expect(await isHeard(socket)).toBe(false);
  });

  test("isn't heard after too many messages, even once its window is over", async () => {
    vi.spyOn(console, "info").mockReturnValue();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    const socket = await connect(SOMEONE, HALF_OPEN);
    for (let sent = 0; sent <= MAX_MESSAGES_PER_WINDOW; sent += 1) {
      socket.send("{}");
    }
    await socket.closed;
    vi.advanceTimersByTime(RATE_WINDOW_MS);

    expect(await isHeard(socket)).toBe(false);
  });

  test("isn't heard after a newer one replaced it", async () => {
    const socket = await connect(SOMEONE, HALF_OPEN);
    await openTabs(MAX_SOCKETS_PER_PLAYER);
    await socket.closed;

    expect(await isHeard(socket)).toBe(false);
  });
});

test("a table reached by its id, as Data Studio can, still opens", async () => {
  await connect();
  await evictDurableObject(blackjackTable());

  const byId = exports.TableObject.get(
    exports.TableObject.idFromString(blackjackTable().id.toString()),
  );
  const names = await runInDurableObject(byId, (_, state) =>
    state.storage.sql
      .exec<{ name: string }>("SELECT name FROM table_record")
      .toArray(),
  );

  expect(names).toEqual([{ name: LOBBY_BLACKJACK }]);
});

describe("a table that wakes from hibernation", () => {
  test("is the table it was", async () => {
    await connect();
    const before = await storedTable();

    await evictDurableObject(blackjackTable());

    expect(await storedTable()).toEqual(before);
  });

  test("still hears a socket that was open", async () => {
    const socket = await connect();
    await evictDurableObject(blackjackTable());

    socket.send("x".repeat(MAX_MESSAGE_BYTES + 1));

    expect(await socket.closed).toEqual({ code: MESSAGE_TOO_BIG });
  });
});
