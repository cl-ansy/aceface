import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createTableRules,
  openTable,
  viewFor,
} from "@aceface/engine/blackjack";
import type { ServerMessage } from "@aceface/engine/blackjack";

import {
  createRemoteTable,
  FIRST_RETRY_MS,
  HEARTBEAT_MS,
  HEARTBEAT_TIMEOUT_MS,
  MAX_RETRY_MS,
  MAX_SIGN_IN_REFUSALS,
} from "@/connection/RemoteTable";
import type {
  ConnectionStatus,
  TableConnection,
} from "@/connection/TableConnection";
import { FakeDocument } from "@/connection/testing/fakeDocument";
import {
  FakeSocket,
  latestSocket,
  stubWebSocket,
} from "@/connection/testing/fakeSocket";
import type { SignInResult } from "@/session/guestSession";

const SOCKET_URL = "wss://gambaly.com/table/main/socket";
const TABLE_FULL = 4001;
const SOCKET_REPLACED = 4002;
const ABNORMAL_CLOSURE = 1006;
/** With this, a wait is as long as its backoff allows. */
const LONGEST_WAIT = 1;

const VIEW = viewFor(
  openTable(createTableRules(), 0, (cards) => cards),
  [],
);
const SNAPSHOT: ServerMessage = { kind: "snapshot", view: VIEW };

let document: FakeDocument;
let win: EventTarget & { readonly document: FakeDocument };
let signIn: ReturnType<typeof vi.fn<() => Promise<SignInResult>>>;
let connections: Array<TableConnection>;

beforeEach(() => {
  vi.useFakeTimers();
  stubWebSocket();
  document = new FakeDocument();
  win = Object.assign(new EventTarget(), { document });
  signIn = vi.fn(() => Promise.resolve<SignInResult>("signedIn"));
  connections = [];
});

afterEach(() => {
  for (const connection of connections) {
    connection.close();
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Lets what's already resolved run, without moving the clock. */
async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

async function connect(random = () => LONGEST_WAIT) {
  const connection = createRemoteTable({
    socketUrl: SOCKET_URL,
    session: { signIn },
    win,
    random,
  });
  connections.push(connection);
  const messages: Array<ServerMessage> = [];
  const statuses: Array<ConnectionStatus> = [];
  connection.subscribe((message) => messages.push(message));
  connection.subscribeStatus((status) => statuses.push(status));
  await settle();
  return { connection, messages, statuses };
}

function bringUp(socket: FakeSocket): void {
  socket.open();
  socket.receive("pong");
  socket.receive(SNAPSHOT);
}

/** Connected, with the table's snapshot in. */
async function online(random?: () => number) {
  const table = await connect(random);
  bringUp(latestSocket());
  return table;
}

describe("connecting", () => {
  it("opens no socket until the player is signed in", async () => {
    const { promise, resolve } = Promise.withResolvers<SignInResult>();
    signIn.mockReturnValue(promise);
    await connect();
    const openedBefore = FakeSocket.opened.length;

    resolve("signedIn");
    await settle();

    expect([openedBefore, FakeSocket.opened.map(({ url }) => url)]).toEqual([
      0,
      [SOCKET_URL],
    ]);
  });

  it("is online once the snapshot is in", async () => {
    const { statuses } = await online();

    expect(statuses).toEqual(["connecting", "online"]);
  });

  it("passes on the table's messages in order", async () => {
    const { messages } = await online();
    const update: ServerMessage = { kind: "update", view: VIEW, events: [] };
    const rejected: ServerMessage = { kind: "rejected", reason: "seatTaken" };

    latestSocket().receive(update);
    latestSocket().receive(rejected);

    expect(messages).toEqual([SNAPSHOT, update, rejected]);
  });

  it("drops a message of a kind it doesn't know", async () => {
    const { messages } = await online();

    latestSocket().receive({ kind: "confetti" });

    expect(messages).toEqual([SNAPSHOT]);
  });

  it("gives a late listener the latest view as a snapshot", async () => {
    const { connection } = await online();
    const view = { ...VIEW, seq: VIEW.seq + 1 };
    latestSocket().receive({ kind: "update", view, events: [] });
    const late: Array<ServerMessage> = [];

    connection.subscribe((message) => late.push(message));
    await settle();

    expect(late).toEqual([{ kind: "snapshot", view }]);
  });

  it("tells a listener that unsubscribed nothing", async () => {
    const { connection } = await connect();
    const listener = vi.fn();
    connection.subscribe(listener)();

    await settle();
    bringUp(latestSocket());

    expect(listener).not.toHaveBeenCalled();
  });
});

describe("sending", () => {
  it("asks for a seat", async () => {
    const { connection } = await online();

    connection.sit(3);

    expect(latestSocket().sent.at(-1)).toBe('{"type":"sit","seat":3}');
  });

  it("sends an action with its seat", async () => {
    const { connection } = await online();

    connection.send(3, { type: "bet", amountCents: 1000 });

    expect(latestSocket().sent.at(-1)).toBe(
      '{"type":"act","seat":3,"action":{"type":"bet","amountCents":1000}}',
    );
  });

  it("drops an action sent while disconnected", async () => {
    const { connection } = await online();
    latestSocket().closeWith(ABNORMAL_CLOSURE);

    connection.send(3, { type: "hit" });
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    bringUp(latestSocket());

    expect(FakeSocket.opened.flatMap(({ sent }) => sent)).toEqual([
      "ping",
      "ping",
    ]);
  });
});

describe("the heartbeat", () => {
  it("pings as soon as the socket opens", async () => {
    await connect();

    latestSocket().open();

    expect(latestSocket().sent).toEqual(["ping"]);
  });

  it("pings again every HEARTBEAT_MS", async () => {
    await online();

    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    latestSocket().receive("pong");
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);

    expect(latestSocket().sent).toEqual(["ping", "ping", "ping"]);
  });

  it("closes a socket that misses a pong", async () => {
    const { statuses } = await online();
    const socket = latestSocket();

    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS + HEARTBEAT_TIMEOUT_MS);

    expect(socket.readyState).toBe(FakeSocket.CLOSING);
    expect(statuses.at(-1)).toBe("reconnecting");
  });

  it("gives up on a socket that never opens", async () => {
    const { statuses } = await connect();

    await vi.advanceTimersByTimeAsync(HEARTBEAT_TIMEOUT_MS);

    expect(statuses).toEqual(["connecting", "reconnecting"]);
  });

  it("doesn't hear a socket it gave up on", async () => {
    const { messages } = await online();
    const dead = latestSocket();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS + HEARTBEAT_TIMEOUT_MS);

    dead.receive(SNAPSHOT);
    dead.closeWith(TABLE_FULL);

    expect(messages).toEqual([SNAPSHOT]);
  });
});

/** Fails each attempt as it's made, and says how long each took to come. */
async function waitsUntilAttempts(count: number): Promise<Array<number>> {
  const waits: Array<number> = [];
  for (let attempt = 0; attempt < count; attempt += 1) {
    latestSocket().closeWith(ABNORMAL_CLOSURE);
    const openedBefore = FakeSocket.opened.length;
    const failedAt = Date.now();
    while (FakeSocket.opened.length === openedBefore) {
      await vi.advanceTimersToNextTimerAsync();
    }
    waits.push(Date.now() - failedAt);
  }
  return waits;
}

describe("reconnecting", () => {
  it("waits twice as long each time, up to MAX_RETRY_MS", async () => {
    await online();

    const waits = await waitsUntilAttempts(7);

    expect(waits).toEqual([
      1000,
      2000,
      4000,
      8000,
      16_000,
      MAX_RETRY_MS,
      MAX_RETRY_MS,
    ]);
  });

  it("can come back in half the time, so everyone doesn't at once", async () => {
    await online(() => 0);

    const waits = await waitsUntilAttempts(1);

    expect(waits).toEqual([FIRST_RETRY_MS / 2]);
  });

  it("starts from the shortest wait again after being online", async () => {
    await online();
    await waitsUntilAttempts(3);
    bringUp(latestSocket());

    const waits = await waitsUntilAttempts(1);

    expect(waits).toEqual([FIRST_RETRY_MS]);
  });

  it("asks for the session again before each socket", async () => {
    await online();

    await waitsUntilAttempts(2);

    expect(signIn).toHaveBeenCalledTimes(3);
  });

  it("delivers a fresh snapshot", async () => {
    const { messages, statuses } = await online();

    await waitsUntilAttempts(1);
    bringUp(latestSocket());

    expect(messages).toEqual([SNAPSHOT, SNAPSHOT]);
    expect(statuses).toEqual([
      "connecting",
      "online",
      "reconnecting",
      "online",
    ]);
  });

  it("keeps trying while the server can't be reached", async () => {
    signIn.mockResolvedValue("unreachable");

    const { statuses } = await connect();
    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(statuses.at(-1)).toBe("reconnecting");
    expect(FakeSocket.opened).toEqual([]);
  });

  it("tries at once when the browser comes back online", async () => {
    await online();
    latestSocket().closeWith(ABNORMAL_CLOSURE);

    win.dispatchEvent(new Event("online"));
    await settle();

    expect(FakeSocket.opened).toHaveLength(2);
  });

  it("tries at once when the tab becomes visible", async () => {
    await online();
    latestSocket().closeWith(ABNORMAL_CLOSURE);

    document.dispatchEvent(new Event("visibilitychange"));
    await settle();

    expect(FakeSocket.opened).toHaveLength(2);
  });

  it("keeps waiting when the tab is hidden", async () => {
    await online();
    latestSocket().closeWith(ABNORMAL_CLOSURE);
    document.visibilityState = "hidden";

    document.dispatchEvent(new Event("visibilitychange"));
    await settle();

    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("makes one attempt at a time", async () => {
    await online();
    latestSocket().closeWith(ABNORMAL_CLOSURE);

    win.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect(FakeSocket.opened).toHaveLength(2);
  });

  it("checks an open socket when the tab becomes visible", async () => {
    const { statuses } = await online();

    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(HEARTBEAT_TIMEOUT_MS);

    expect(statuses.at(-1)).toBe("reconnecting");
  });
});

describe.each([
  [TABLE_FULL, "tableFull"],
  [SOCKET_REPLACED, "openedElsewhere"],
] as const)("a close with %i", (code, status) => {
  it(`is ${status}, and nothing tries again`, async () => {
    const { statuses } = await online();

    latestSocket().closeWith(code);
    win.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(statuses).toEqual(["connecting", "online", status]);
    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("tries again when asked to", async () => {
    const { connection, statuses } = await online();
    latestSocket().closeWith(code);

    connection.reconnect();
    await settle();
    bringUp(latestSocket());

    expect(statuses.slice(2)).toEqual([status, "connecting", "online"]);
  });
});

describe("a full table", () => {
  it("is known from its message, before the close arrives", async () => {
    const { messages, statuses } = await connect();
    latestSocket().open();

    latestSocket().receive({ kind: "tableFull" });
    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(statuses).toEqual(["connecting", "tableFull"]);
    expect(messages).toEqual([]);
    expect(FakeSocket.opened).toHaveLength(1);
  });
});

describe("a visitor Turnstile refuses", () => {
  beforeEach(() => {
    signIn.mockResolvedValue("refused");
  });

  it("is told after MAX_SIGN_IN_REFUSALS", async () => {
    const { statuses } = await connect();

    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(signIn).toHaveBeenCalledTimes(MAX_SIGN_IN_REFUSALS);
    expect(statuses.at(-1)).toBe("signInFailed");
  });

  it("can try as often again", async () => {
    const { connection } = await connect();
    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    connection.reconnect();
    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(signIn).toHaveBeenCalledTimes(2 * MAX_SIGN_IN_REFUSALS);
  });

  it("gets in when a later try passes", async () => {
    const { statuses } = await connect();
    signIn.mockResolvedValue("signedIn");

    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    bringUp(latestSocket());

    expect(statuses.at(-1)).toBe("online");
  });
});

describe("reconnect", () => {
  it("does nothing while online", async () => {
    const { connection } = await online();

    connection.reconnect();
    await settle();

    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("doesn't cut a wait short", async () => {
    const { connection } = await online();
    latestSocket().closeWith(ABNORMAL_CLOSURE);

    connection.reconnect();
    await settle();

    expect(FakeSocket.opened).toHaveLength(1);
  });
});

describe("close", () => {
  it("closes the socket", async () => {
    const { connection } = await online();

    connection.close();

    expect(latestSocket().readyState).toBe(FakeSocket.CLOSING);
  });

  it("stops a wait to reconnect", async () => {
    const { connection } = await online();
    latestSocket().closeWith(ABNORMAL_CLOSURE);

    connection.close();
    win.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(MAX_RETRY_MS);

    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("opens no socket when it comes during sign-in", async () => {
    const { promise, resolve } = Promise.withResolvers<SignInResult>();
    signIn.mockReturnValue(promise);
    const { connection } = await connect();

    connection.close();
    resolve("signedIn");
    await settle();

    expect(FakeSocket.opened).toEqual([]);
  });
});
