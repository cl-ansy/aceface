import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import {
  MAX_MESSAGE_BYTES,
  MAX_MESSAGES_PER_WINDOW,
  MAX_SOCKETS_PER_PLAYER,
  MAX_VIEWERS,
  RATE_WINDOW_MS,
  SOCKET_REPLACED,
  TABLE_FULL,
  USER_ID_HEADER,
} from "./tableObject.ts";
import { createGuest, ORIGIN, stubTurnstile } from "./testing/guest.ts";
import { mainTable, stackTable } from "./testing/seats.ts";
import { acceptSocket, requestSocket } from "./testing/socket.ts";
import type { TestSocket } from "./testing/socket.ts";

const POLICY_VIOLATION = 1008;
const MESSAGE_TOO_BIG = 1009;

const sockets: Array<TestSocket> = [];
const unanswered: Array<Response> = [];

beforeEach(() => {
  stubTurnstile(true);
});

afterEach(async () => {
  for (const socket of sockets.splice(0)) {
    socket.close();
  }
  for (const response of unanswered.splice(0)) {
    acceptSocket(response);
  }
  // The in-process client hears no close event for its own close, so ask the table.
  await vi.waitFor(async () => {
    expect(await attachments()).toEqual([]);
  });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Goes straight to the table, past the session check, as whoever the Worker says. */
function requestAs(userId: string): Promise<Response> {
  return mainTable().fetch(`${ORIGIN}/table/main/socket`, {
    headers: { upgrade: "websocket", [USER_ID_HEADER]: userId },
  });
}

async function connect(userId = "someone"): Promise<TestSocket> {
  const socket = acceptSocket(await requestAs(userId));
  sockets.push(socket);
  return socket;
}

/** A socket the table has closed whose client hasn't answered, so the table still lists it. */
async function leaveClosing(userId: string): Promise<void> {
  const response = await requestAs(userId);
  unanswered.push(response);
  await runInDurableObject(mainTable(), (_, state) => {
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
async function storeSitting(userId: string, status: string): Promise<void> {
  await runInDurableObject(mainTable(), (_, state) => {
    state.storage.sql.exec(
      "UPDATE table_record SET sittings = ?",
      JSON.stringify([{ ref: "a", seat: 3, userId, status, owedCents: 0 }]),
    );
  });
  await evictDurableObject(mainTable());
}

/** What the table keeps with each socket it lists, as JSON. */
function attachments(): Promise<Array<string>> {
  return runInDurableObject(mainTable(), (_, state) =>
    state
      .getWebSockets()
      .map((socket) => JSON.stringify(socket.deserializeAttachment())),
  );
}

function openCount(): Promise<number> {
  return runInDurableObject(
    mainTable(),
    (_, state) =>
      state
        .getWebSockets()
        .filter(({ readyState }) => readyState === WebSocket.OPEN).length,
  );
}

function storedTable(): Promise<Array<Record<string, SqlStorageValue>>> {
  return runInDurableObject(mainTable(), (_, state) =>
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
      "https://gambaly.com/table/main/socket",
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

  test("the user is the session's, whatever the client's headers say", async () => {
    const { id, cookie } = await createGuest();

    const socket = acceptSocket(
      await requestSocket({ cookie, [USER_ID_HEADER]: "someone-else" }),
    );
    sockets.push(socket);

    expect(await attachments()).toEqual([
      JSON.stringify({ userId: id, order: 1 }),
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
    await evictDurableObject(mainTable());

    await connect();
    await connect();

    expect(await first?.closed).toEqual({ code: SOCKET_REPLACED });
    expect(await second?.closed).toEqual({ code: SOCKET_REPLACED });
    expect(await openCount()).toBe(MAX_SOCKETS_PER_PLAYER);
  });

  test("don't count one that's closing", async () => {
    await openTabs(MAX_SOCKETS_PER_PLAYER - 1);
    await leaveClosing("someone");

    await connect();

    expect(await openCount()).toBe(MAX_SOCKETS_PER_PLAYER);
  });
});

describe("a table with all its viewers", () => {
  beforeEach(async () => {
    await stackTable([]);
    await Promise.all(
      Array.from({ length: MAX_VIEWERS }, (_, viewer) =>
        connect(`viewer-${viewer}`),
      ),
    );
  });

  test("tells one more that it's full", async () => {
    const late = await connect("late");

    expect(await late.closed).toEqual({ code: TABLE_FULL });
    expect(await openCount()).toBe(MAX_VIEWERS);
  });

  test("is still full after it wakes", async () => {
    await evictDurableObject(mainTable());

    const late = await connect("late");

    expect(await late.closed).toEqual({ code: TABLE_FULL });
  });

  test.each(["seated", "settling"])(
    "lets a %s player back in",
    async (status) => {
      await storeSitting("player", status);

      const player = await connect("player");

      expect(JSON.parse(await player.next())).toMatchObject({
        kind: "snapshot",
      });
    },
  );

  test("turns away a player whose hand is over", async () => {
    await storeSitting("player", "owed");

    const player = await connect("player");

    expect(await player.closed).toEqual({ code: TABLE_FULL });
  });

  test("lets a viewer open another tab", async () => {
    const tab = await connect("viewer-0");

    expect(JSON.parse(await tab.next())).toMatchObject({ kind: "snapshot" });
  });

  test("doesn't count a viewer whose socket is closing", async () => {
    sockets[0]?.close();
    await vi.waitFor(async () => {
      expect(await openCount()).toBe(MAX_VIEWERS - 1);
    });
    await leaveClosing("viewer-0");

    const late = await connect("late");

    expect(JSON.parse(await late.next())).toMatchObject({ kind: "snapshot" });
  });

  test("takes one more once a viewer goes", async () => {
    sockets[0]?.close();
    await vi.waitFor(async () => {
      expect(await openCount()).toBe(MAX_VIEWERS - 1);
    });

    const late = await connect("late");

    expect(JSON.parse(await late.next())).toMatchObject({ kind: "snapshot" });
  });
});

describe("a table's socket", () => {
  test("answers a ping", async () => {
    const socket = await connect();
    await socket.next();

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

  test("stays open through as many messages as its window allows", async () => {
    vi.spyOn(console, "info").mockReturnValue();
    const socket = await connect();
    await socket.next();

    for (let sent = 0; sent < MAX_MESSAGES_PER_WINDOW; sent += 1) {
      socket.send("{}");
    }
    socket.send("ping");

    expect(await socket.next()).toBe("pong");
  });

  test("counts afresh once its window is over", async () => {
    vi.spyOn(console, "info").mockReturnValue();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    const socket = await connect();
    await socket.next();
    const fillWindow = () => {
      for (let sent = 0; sent < MAX_MESSAGES_PER_WINDOW; sent += 1) {
        socket.send("{}");
      }
      socket.send("ping");
    };
    fillWindow();
    await socket.next();

    vi.advanceTimersByTime(RATE_WINDOW_MS);
    fillWindow();

    expect(await socket.next()).toBe("pong");
  });

  test.each(["not json", '{"type":"shuffle"}', new ArrayBuffer(1)])(
    "logs a message it can't read: %s",
    async (message) => {
      const log = vi.spyOn(console, "info").mockReturnValue();
      const socket = await connect();

      socket.send(message);

      await vi.waitFor(() => {
        expect(log).toHaveBeenCalledWith(
          JSON.stringify({
            log: "invalidMessage",
            table: "main",
            user: "someone",
          }),
        );
      });
    },
  );
});

test("a table reached by its id, as Data Studio can, still opens", async () => {
  await connect();
  await evictDurableObject(mainTable());

  const byId = exports.TableObject.get(
    exports.TableObject.idFromString(mainTable().id.toString()),
  );
  const names = await runInDurableObject(byId, (_, state) =>
    state.storage.sql
      .exec<{ name: string }>("SELECT name FROM table_record")
      .toArray(),
  );

  expect(names).toEqual([{ name: "main" }]);
});

describe("a table that wakes from hibernation", () => {
  test("is the table it was", async () => {
    await connect();
    const before = await storedTable();

    await evictDurableObject(mainTable());

    expect(await storedTable()).toEqual(before);
  });

  test("still hears a socket that was open", async () => {
    const socket = await connect();
    await evictDurableObject(mainTable());

    socket.send("x".repeat(MAX_MESSAGE_BYTES + 1));

    expect(await socket.closed).toEqual({ code: MESSAGE_TOO_BIG });
  });
});
