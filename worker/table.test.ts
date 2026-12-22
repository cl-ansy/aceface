import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  MAX_MESSAGE_BYTES,
  MAX_MESSAGES_PER_WINDOW,
  RATE_WINDOW_MS,
} from "./tableObject.ts";
import { createGuest, stubTurnstile } from "./testing/guest.ts";
import { openSocket, requestSocket } from "./testing/socket.ts";
import type { TestSocket } from "./testing/socket.ts";

const POLICY_VIOLATION = 1008;
const MESSAGE_TOO_BIG = 1009;

const sockets: Array<TestSocket> = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) {
    socket.close();
  }
  // The in-process client hears no close event for its own close, so ask the table.
  await vi.waitFor(async () => {
    expect(await attachments()).toEqual([]);
  });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function connect(headers?: Record<string, string>): Promise<TestSocket> {
  const socket = await openSocket(headers);
  sockets.push(socket);
  return socket;
}

function mainTable() {
  return exports.TableObject.getByName("main");
}

/** Who the table takes each of its sockets for, as JSON. */
function attachments(): Promise<Array<string>> {
  return runInDurableObject(mainTable(), (_, state) =>
    state
      .getWebSockets()
      .map((socket) => JSON.stringify(socket.deserializeAttachment())),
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

  test("a spectator gets a snapshot with no seat of their own", async () => {
    const socket = await connect();

    expect(JSON.parse(await socket.next())).toMatchObject({
      kind: "snapshot",
      view: { phase: "waiting", you: null },
    });
  });

  test("a signed-in player's socket carries their id", async () => {
    stubTurnstile(true);
    const { id, cookie } = await createGuest();

    await connect({ cookie });

    expect(await attachments()).toEqual([JSON.stringify({ userId: id })]);
  });

  test("a client can't name its own user", async () => {
    await connect({ "x-user-id": "someone-else" });

    expect(await attachments()).toEqual([JSON.stringify({ userId: null })]);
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
          JSON.stringify({ log: "invalidMessage", table: "main" }),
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
