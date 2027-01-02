import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CardName } from "@aceface/engine";
import {
  applyClientEvent,
  applyIntent,
  clientMessageSchema,
  createTableRules,
  openTable,
  publicView,
  redactEvent,
  viewFor,
} from "@aceface/engine/blackjack";
import type {
  PlayerAction,
  ServerMessage,
  TableIntent,
} from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { createRemoteTable } from "@/connection/RemoteTable";
import {
  FIRST_RETRY_MS,
  HEARTBEAT_MS,
  HEARTBEAT_TIMEOUT_MS,
  MAX_RETRY_MS,
  MAX_SIGN_IN_REFUSALS,
} from "@/connection/serverSocket";
import { onOwnClock } from "@/connection/blackjack";
import type { BlackjackTypes, TableConnection } from "@/connection/blackjack";
import type {
  ConnectionStatus,
  SeatNames,
  Wallet,
} from "@/connection/TableConnection";
import { FakeDocument } from "@/connection/testing/fakeDocument";
import {
  FakeSocket,
  latestSocket,
  stubWebSocket,
} from "@/connection/testing/fakeSocket";
import type { SignInResult } from "@/session/guestSession";
import type { TableLookup } from "@/session/tableRequests";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { RESULTS_HOLD_MS } from "@/scene/common/timeline/resultsHold";
import { bindTableConnection } from "@/state/bindTableConnection";
import { EMPTY_WALLET } from "@/state/testing/wallet";

const SOCKET_URL = "wss://gambaly.com/table/main/socket";
const TABLE_FULL = 4001;
const SOCKET_REPLACED = 4002;
const REMOVED = 4005;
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

async function connect(
  random = () => LONGEST_WAIT,
  lookUp: (() => Promise<TableLookup>) | null = null,
) {
  const connection = createRemoteTable<BlackjackTypes>({
    socketUrl: SOCKET_URL,
    lookUp,
    session: { signIn },
    win,
    onOwnClock,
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
  socket.receive({ ...SNAPSHOT, sentAt: Date.now() });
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

  it("is online only after the snapshot is delivered", async () => {
    const order: Array<string> = [];
    const { connection } = await connect();
    connection.subscribe(({ kind }) => order.push(kind));
    connection.subscribeStatus((status) => order.push(status));
    await settle();

    bringUp(latestSocket());
    await waitsUntilAttempts(1);
    bringUp(latestSocket());

    expect(order).toEqual([
      "connecting",
      "snapshot",
      "online",
      "reconnecting",
      "snapshot",
      "online",
    ]);
  });

  it("passes on every refusal, repeats included", async () => {
    const { messages } = await online();
    const rejected: ServerMessage = { kind: "rejected", reason: "notYourTurn" };

    latestSocket().receive(rejected);
    latestSocket().receive(rejected);

    expect(messages).toMatchObject([SNAPSHOT, rejected, rejected]);
  });

  it("passes on the table's messages in order", async () => {
    const { messages } = await online();
    const update: ServerMessage = { kind: "update", view: VIEW, events: [] };
    const rejected: ServerMessage = { kind: "rejected", reason: "seatTaken" };

    latestSocket().receive({ ...update, sentAt: Date.now() });
    latestSocket().receive(rejected);

    expect(messages).toMatchObject([SNAPSHOT, update, rejected]);
  });

  it("drops a message of a kind it doesn't know", async () => {
    const { messages } = await online();

    latestSocket().receive({ kind: "confetti" });

    expect(messages).toMatchObject([SNAPSHOT]);
  });

  it("gives a late listener the latest view as a snapshot", async () => {
    const { connection } = await online();
    const view = { ...VIEW, seq: VIEW.seq + 1 };
    latestSocket().receive({ kind: "update", view, events: [], sentAt: 0 });
    const late: Array<ServerMessage> = [];

    connection.subscribe((message) => late.push(message));
    await settle();

    expect(late).toMatchObject([{ kind: "snapshot", view }]);
  });

  it("gives a listener that subscribes while disconnected only the next snapshot", async () => {
    const { connection } = await online();
    latestSocket().closeWith(ABNORMAL_CLOSURE);
    const late: Array<ServerMessage> = [];
    connection.subscribe((message) => late.push(message));
    await settle();
    const heardWhileDisconnected = [...late];

    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    bringUp(latestSocket());

    expect([heardWhileDisconnected, late]).toMatchObject([[], [SNAPSHOT]]);
  });

  it("acts on a deadline that runs out", async () => {
    const { connection } = await connect();

    expect(connection.hasTimeLimits).toBe(true);
  });
});

/** What says the browser may be able to connect again. */
const COMEBACKS = [
  {
    name: "an online event",
    comeBack: () => win.dispatchEvent(new Event("online")),
  },
  {
    name: "a tab show",
    comeBack: () => document.dispatchEvent(new Event("visibilitychange")),
  },
];

function lookUpWith(answer: TableLookup) {
  return vi.fn(() => Promise.resolve(answer));
}

describe("a table with a code", () => {
  const FOUND: TableLookup = { kind: "found", code: "ABC234" };
  const MISSING: TableLookup = { kind: "missing" };
  const FAILED: TableLookup = { kind: "failed", reason: "noAnswer" };

  it("opens no socket until the table is found", async () => {
    const { promise, resolve } = Promise.withResolvers<TableLookup>();
    await connect(undefined, () => promise);
    const openedBefore = FakeSocket.opened.length;

    resolve(FOUND);
    await settle();

    expect([openedBefore, FakeSocket.opened.length]).toEqual([0, 1]);
  });

  it("isn't asked about until the player is signed in", async () => {
    signIn.mockResolvedValue("unreachable");
    const lookUp = lookUpWith(FOUND);

    await connect(undefined, lookUp);

    expect(lookUp).not.toHaveBeenCalled();
  });

  it("is asked about again before the next socket", async () => {
    const lookUp = lookUpWith(FOUND);
    await connect(undefined, lookUp);
    bringUp(latestSocket());

    await waitsUntilAttempts(1);

    expect(lookUp).toHaveBeenCalledTimes(2);
  });

  it("stops when it's missing", async () => {
    const { statuses } = await connect(undefined, lookUpWith(MISSING));

    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(statuses).toEqual(["connecting", "tableMissing"]);
  });

  it("opens no socket when it's missing", async () => {
    await connect(undefined, lookUpWith(MISSING));

    expect(FakeSocket.opened).toEqual([]);
  });

  it("is only a lost connection when the question fails", async () => {
    const { statuses } = await connect(undefined, lookUpWith(FAILED));

    expect(statuses).toEqual(["connecting", "reconnecting"]);
  });

  it("is asked about again after a question that failed", async () => {
    const lookUp = lookUpWith(FOUND).mockResolvedValueOnce(FAILED);
    await connect(undefined, lookUp);

    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("is asked about again when the lookup throws", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const bug = new Error("A bug in the lookup");
    const lookUp = lookUpWith(FOUND).mockRejectedValueOnce(bug);
    await connect(undefined, lookUp);

    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect(FakeSocket.opened).toHaveLength(1);
    expect(log).toHaveBeenCalledExactlyOnceWith(bug);
    log.mockRestore();
  });

  it.each(COMEBACKS)(
    "is asked about again at once when $name came during the lookup",
    async ({ comeBack }) => {
      const { promise, resolve } = Promise.withResolvers<TableLookup>();
      const lookUp = lookUpWith(FOUND).mockReturnValueOnce(promise);
      await connect(undefined, lookUp);

      comeBack();
      resolve(FAILED);
      await settle();

      expect(FakeSocket.opened).toHaveLength(1);
    },
  );

  it("opens no socket when it's found after a close", async () => {
    const { promise, resolve } = Promise.withResolvers<TableLookup>();
    const { connection } = await connect(undefined, () => promise);
    connection.close();

    resolve(FOUND);
    await settle();

    expect(FakeSocket.opened).toEqual([]);
  });
});

describe("sending", () => {
  it("asks for a seat", async () => {
    const { connection } = await online();

    connection.sit(3);

    expect(latestSocket().sent.at(-1)).toBe(
      `{"type":"sit","seat":3,"seq":${VIEW.seq}}`,
    );
  });

  it("sends an action with its seat", async () => {
    const { connection } = await online();

    connection.send(3, { type: "bet", amountCents: 1000 });

    expect(latestSocket().sent.at(-1)).toBe(
      `{"type":"act","seat":3,"seq":${VIEW.seq},"action":{"type":"bet","amountCents":1000}}`,
    );
  });

  it.each<PlayerAction>([
    { type: "bet", amountCents: 1000 },
    { type: "insurance", take: false },
  ])("sends $type as the table reads it", async (action) => {
    const { connection } = await online();

    connection.send(7, action);

    expect(
      clientMessageSchema.parse(JSON.parse(latestSocket().sent.at(-1) ?? "")),
    ).toEqual({ type: "act", seat: 7, seq: VIEW.seq, action });
  });

  it("sends the seq of the latest view", async () => {
    const { connection } = await online();
    const view = { ...VIEW, seq: VIEW.seq + 5 };
    latestSocket().receive({ kind: "update", view, events: [], sentAt: 0 });

    connection.sit(3);

    expect(JSON.parse(latestSocket().sent.at(-1) ?? "")).toMatchObject({
      seq: view.seq,
    });
  });

  it("never sends an action again on a new socket", async () => {
    const { connection } = await online();
    connection.send(3, { type: "hit" });
    latestSocket().closeWith(ABNORMAL_CLOSURE);
    await waitsUntilAttempts(1);

    bringUp(latestSocket());

    expect(FakeSocket.opened).toHaveLength(2);
    expect(latestSocket().sent).toEqual(["ping"]);
  });

  it("sends nothing on a new socket before its snapshot", async () => {
    const { connection } = await online();
    await waitsUntilAttempts(1);
    latestSocket().open();

    connection.send(3, { type: "hit" });
    bringUp(latestSocket());

    expect(new Set(FakeSocket.opened.flatMap(({ sent }) => sent))).toEqual(
      new Set(["ping"]),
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

    expect(messages).toMatchObject([SNAPSHOT]);
  });

  it("keeps the new socket when a dead one closes late", async () => {
    const { statuses } = await online();
    const dead = latestSocket();
    await vi.advanceTimersByTimeAsync(
      HEARTBEAT_MS + HEARTBEAT_TIMEOUT_MS + FIRST_RETRY_MS,
    );
    bringUp(latestSocket());

    dead.closeWith(TABLE_FULL);

    expect(statuses.at(-1)).toBe("online");
    expect(latestSocket().readyState).toBe(FakeSocket.OPEN);
    expect(FakeSocket.opened).toHaveLength(2);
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

  it("starts from the shortest wait again after lasting a heartbeat", async () => {
    await online();
    await waitsUntilAttempts(3);
    bringUp(latestSocket());
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);

    const waits = await waitsUntilAttempts(1);

    expect(waits).toEqual([FIRST_RETRY_MS]);
  });

  it("asks for the session again before each socket", async () => {
    await online();

    await waitsUntilAttempts(2);

    expect(signIn).toHaveBeenCalledTimes(3);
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

  it.each(COMEBACKS)(
    "tries again at once when $name came during sign-in",
    async ({ comeBack }) => {
      const { promise, resolve } = Promise.withResolvers<SignInResult>();
      signIn.mockReturnValueOnce(promise);
      await connect();

      comeBack();
      resolve("unreachable");
      await settle();

      expect(FakeSocket.opened).toHaveLength(1);
    },
  );

  it("tries again at once when the browser came online while connecting", async () => {
    await connect();

    win.dispatchEvent(new Event("online"));
    latestSocket().closeWith(ABNORMAL_CLOSURE);
    await settle();

    expect(FakeSocket.opened).toHaveLength(2);
  });

  it("tries at once only once, and keeps the count", async () => {
    await online();
    await waitsUntilAttempts(3);

    win.dispatchEvent(new Event("online"));
    win.dispatchEvent(new Event("online"));
    const waits = await waitsUntilAttempts(2);

    expect(waits).toEqual([0, 16_000]);
  });

  it("forgets the browser came online once it's online itself", async () => {
    await connect();
    win.dispatchEvent(new Event("online"));
    bringUp(latestSocket());

    const waits = await waitsUntilAttempts(1);

    expect(waits).toEqual([FIRST_RETRY_MS]);
  });

  it("forgets the browser came online while stopped", async () => {
    const { connection } = await online();
    latestSocket().closeWith(TABLE_FULL);
    win.dispatchEvent(new Event("online"));
    connection.reconnect();
    await settle();

    const waits = await waitsUntilAttempts(1);

    expect(waits).toEqual([FIRST_RETRY_MS]);
  });

  it("tries again when signing in throws", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const bug = new Error("A bug in signing in");
    signIn.mockRejectedValueOnce(bug);
    await connect();

    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect(FakeSocket.opened).toHaveLength(1);
    expect(log).toHaveBeenCalledExactlyOnceWith(bug);
    log.mockRestore();
  });

  it.each([
    ["isn't JSON", "{"],
    ["has no view", { kind: "snapshot", sentAt: 0 }],
  ])("starts again on a first message that %s", async (_name, unreadable) => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { messages, statuses } = await connect();
    const socket = latestSocket();
    socket.open();

    socket.receive(unreadable);
    socket.receive({ kind: "update", view: VIEW, events: [], sentAt: 0 });
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    bringUp(latestSocket());

    expect(messages).toMatchObject([SNAPSHOT]);
    expect(statuses).toEqual(["connecting", "reconnecting", "online"]);
    log.mockRestore();
  });

  it("keeps waiting when the tab is hidden", async () => {
    await online();
    latestSocket().closeWith(ABNORMAL_CLOSURE);
    document.visibilityState = "hidden";

    document.dispatchEvent(new Event("visibilitychange"));
    await settle();

    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("doesn't ping a socket that's still connecting when the browser comes online", async () => {
    await connect();
    const send = vi.spyOn(latestSocket(), "send");

    win.dispatchEvent(new Event("online"));

    expect(send).not.toHaveBeenCalled();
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
  [REMOVED, "removed"],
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

describe("the table's clock", () => {
  const DELAY_MS = 200;
  const SEAT = 3;
  const BET_CENTS = 1000;
  const HANDS = {
    insurance: ["HT", "SA", "H5", "S9"],
    turn: ["HT", "S6", "H5", "S9"],
  } satisfies Record<string, ReadonlyArray<CardName>>;

  /** Seat 3 bets, and is dealt what opens the window. */
  function play(window: keyof typeof HANDS, now: number) {
    let state = seatedTable([SEAT, 5], { shoeTop: HANDS[window] });
    const steps: Array<Extract<ServerMessage, { kind: "update" }>> = [];
    const start = viewFor(state, [SEAT]);
    const run = (intent: TableIntent) => {
      const result = applyIntent(state, intent, now, (cards) => cards);
      if (result.kind === "rejected") {
        throw new Error(result.reason);
      }
      state = result.state;
      steps.push({
        kind: "update",
        view: viewFor(state, [SEAT]),
        events: result.events.map(redactEvent),
      });
    };
    run({ type: "bet", seat: SEAT, amountCents: BET_CENTS });
    run({ type: "sitOut", seat: 5 });
    return { start, steps };
  }

  /** The same play from a table whose clock is this far ahead, each message a while on its way. */
  async function hear(window: keyof typeof HANDS, aheadMs: number) {
    const { messages } = await connect();
    latestSocket().open();
    const sentAt = Date.now() + aheadMs;
    const { start, steps } = play(window, sentAt);
    await vi.advanceTimersByTimeAsync(DELAY_MS);
    for (const message of [{ kind: "snapshot", view: start }, ...steps]) {
      latestSocket().receive({ ...message, sentAt });
    }
    return {
      start,
      heard: messages,
      onTime: play(window, Date.now()),
    };
  }

  describe.each(["turn", "insurance"] as const)("in a round's %s", (window) => {
    it.each([-30_000, 0, 30_000])(
      "%i ms ahead of this one gives the same times",
      async (aheadMs) => {
        const { heard, onTime } = await hear(window, aheadMs);

        expect(heard.slice(1)).toMatchObject(onTime.steps);
        expect(onTime.steps.at(-1)?.view).toMatchObject({
          round: { opensAt: expect.any(Number) },
          deadline: { timer: window, at: expect.any(Number) },
        });
      },
    );

    it("rebuilds from its events to the same view", async () => {
      const { start, heard } = await hear(window, 30_000);

      let rebuilt = publicView(start);
      for (const message of heard) {
        if (message.kind === "update") {
          rebuilt = message.events.reduce(applyClientEvent, rebuilt);
          expect(rebuilt).toMatchObject({
            deadline: message.view.deadline,
            round: message.view.round && {
              opensAt: message.view.round.opensAt,
            },
          });
        }
      }
    });
  });

  /** On time with the snapshot, from a table with the same clock. */
  async function onTime() {
    const { messages } = await online();
    const { steps } = play("turn", Date.now());
    const view = steps.at(-1)?.view;
    return { messages, view, sentAt: Date.now() };
  }

  it("isn't moved by a message that took long", async () => {
    const { messages, view, sentAt } = await onTime();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_TIMEOUT_MS / 2);

    latestSocket().receive({ kind: "update", view, events: [], sentAt });

    expect(messages.at(-1)).toMatchObject({
      view: { round: view?.round, deadline: view?.deadline },
    });
  });

  it.each([-3_600_000, 3_600_000])(
    "follows the device's clock when it's set %i ms",
    async (jumpMs) => {
      const { messages, view, sentAt } = await onTime();
      vi.setSystemTime(Date.now() + jumpMs);

      latestSocket().receive({ kind: "update", view, events: [], sentAt });

      expect(messages.at(-1)).toMatchObject({
        view: { deadline: { at: (view?.deadline?.at ?? 0) + jumpMs } },
      });
    },
  );

  it("is right after a sleep that stopped performance.now()", async () => {
    const sleepMs = 3_600_000;
    const { messages } = await online();
    vi.setSystemTime(Date.now() + sleepMs);
    const { steps } = play("turn", Date.now());
    const view = steps.at(-1)?.view;

    latestSocket().receive({
      kind: "update",
      view,
      events: [],
      sentAt: Date.now(),
    });

    expect(messages.at(-1)).toMatchObject({
      view: { deadline: view?.deadline },
    });
  });

  it("is measured again on each socket", async () => {
    const { messages } = await online();
    await waitsUntilAttempts(1);
    latestSocket().open();
    const { steps } = play("turn", 0);
    const view = steps.at(-1)?.view;

    latestSocket().receive({ kind: "snapshot", view, sentAt: 0 });

    expect(messages.at(-1)).toMatchObject({
      view: { deadline: { at: Date.now() + (view?.deadline?.at ?? 0) } },
    });
  });
});

describe("a round that was over as the page joined", () => {
  const SEAT = 3;
  const SLOW_MS = 3000;
  const CLOCK_OFF_MS = 1_800_000;

  /** The page's timeline, at a table whose last round ended this long before it sends its snapshot. */
  async function joined(endedAgoMs: number, clockOffMs = 0) {
    const { connection } = await connect();
    const timeline = createTimeline({ onWake: () => undefined });
    bindTableConnection(createStore(), connection, timeline);
    await settle();
    // 18 against the dealer's 17.
    const table = messageTable([SEAT], ["ST", "D7", "S8", "CT"]);
    table.bet();
    const { view } = table.act({ type: "stand" });
    const lastRoundEndedAt = Date.now() + clockOffMs - endedAgoMs;
    const sendSnapshot = (delayMs = 0) => {
      latestSocket().open();
      latestSocket().receive({
        kind: "snapshot",
        view: { ...view, lastRoundEndedAt },
        sentAt: Date.now() + clockOffMs - delayMs,
      });
    };
    sendSnapshot();
    return { timeline, sendSnapshot };
  }

  it("stays cleared when the next socket's first message is slow", async () => {
    const { timeline, sendSnapshot } = await joined(2 * RESULTS_HOLD_MS);
    await waitsUntilAttempts(1);

    sendSnapshot(SLOW_MS);

    expect(timeline.displayed()?.lastRound).toBeNull();
  });

  it.each([-CLOCK_OFF_MS, CLOCK_OFF_MS])(
    "is cleared on time by a table whose clock is %i ms off",
    async (clockOffMs) => {
      const leftMs = RESULTS_HOLD_MS / 2;
      const { timeline } = await joined(RESULTS_HOLD_MS - leftMs, clockOffMs);

      const isShown = [leftMs - 1, 1].map((ms) => {
        vi.advanceTimersByTime(ms);
        timeline.advance(performance.now());
        return timeline.displayed()?.lastRound !== null;
      });

      expect(isShown).toEqual([true, false]);
    },
  );

  it("is cleared on time for a page that listens only after the snapshot", async () => {
    const { connection } = await connect();
    latestSocket().open();
    const table = messageTable([SEAT], ["ST", "D7", "S8", "CT"]);
    table.bet();
    const { view } = table.act({ type: "stand" });
    const sentAt = Date.now() + CLOCK_OFF_MS;
    latestSocket().receive({
      kind: "snapshot",
      view: { ...view, lastRoundEndedAt: sentAt - 2 * RESULTS_HOLD_MS },
      sentAt,
    });
    const timeline = createTimeline({ onWake: () => undefined });

    bindTableConnection(createStore(), connection, timeline);
    await settle();

    expect(timeline.displayed()?.lastRound).toBeNull();
  });
});

async function walletsHeard(
  connection: TableConnection,
): Promise<ReadonlyArray<Wallet>> {
  const wallets: Array<Wallet> = [];
  connection.subscribeWallet((wallet) => wallets.push(wallet));
  await settle();
  return wallets;
}

async function namesHeard(
  connection: TableConnection,
): Promise<ReadonlyArray<SeatNames>> {
  const heard: Array<SeatNames> = [];
  connection.subscribeNames((names) => heard.push(names));
  await settle();
  return heard;
}

describe("the names at the table", () => {
  const NAMES_MESSAGE = {
    kind: "names",
    names: [
      { seat: 3, name: "ada lovelace", rounds: 312 },
      { seat: 5, name: "Guest 4821" },
    ],
  };
  const NAMES: SeatNames = new Map([
    [3, { name: "ada lovelace", rounds: 312 }],
    [5, { name: "Guest 4821" }],
  ]);

  it("are reported when the table sends them", async () => {
    const { connection } = await online();
    const heard = await namesHeard(connection);

    latestSocket().receive(NAMES_MESSAGE);

    expect(heard).toEqual([NAMES]);
  });

  it("are the latest ones for a late listener", async () => {
    const { connection } = await online();
    latestSocket().receive(NAMES_MESSAGE);

    expect(await namesHeard(connection)).toEqual([NAMES]);
  });
});

/** Keeps the socket up as the clock moves on. */
async function pass(ms: number): Promise<void> {
  for (let passed = 0; passed < ms; passed += HEARTBEAT_MS / 4) {
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS / 4);
    latestSocket().receive("pong");
  }
}

describe("the wallet", () => {
  it("isn't reported until the table has said", async () => {
    const { connection } = await online();

    expect(await walletsHeard(connection)).toEqual([]);
  });

  it("is reported each time the table says, even unchanged", async () => {
    const { connection } = await online();
    const wallets = await walletsHeard(connection);

    latestSocket().receive({ kind: "wallet", wallet: EMPTY_WALLET });
    latestSocket().receive({ kind: "wallet", wallet: EMPTY_WALLET });

    expect(wallets).toEqual([EMPTY_WALLET, EMPTY_WALLET]);
  });

  it("is the latest one for a late listener", async () => {
    const { connection } = await online();
    latestSocket().receive({ kind: "wallet", wallet: EMPTY_WALLET });

    expect(await walletsHeard(connection)).toEqual([EMPTY_WALLET]);
  });

  it.each<
    [string, string, unknown, (table: TableConnection) => Promise<boolean>]
  >([
    [
      "a marker",
      "/api/wallet/markers",
      undefined,
      (table) => table.takeMarker(crypto.randomUUID()),
    ],
    [
      "a repayment",
      "/api/wallet/repayments",
      '{"amountCents":40000}',
      (table) => table.repayDebt(40_000, crypto.randomUUID()),
    ],
    [
      "a bankruptcy",
      "/api/wallet/bankruptcies",
      undefined,
      (table) => table.declareBankruptcy(),
    ],
  ])("asks the server for %s", async (_name, path, body, ask) => {
    const { connection } = await online();
    const fetchStub = vi.fn<typeof fetch>(async () => new Response());
    vi.stubGlobal("fetch", fetchStub);

    await ask(connection);

    expect(fetchStub.mock.calls.map(([to, init]) => [to, init?.body])).toEqual([
      [path, body],
    ]);
  });

  describe("of a player who went bankrupt today", () => {
    const EVENING = Date.UTC(2026, 11, 22, 22);
    const HOUR_MS = 3_600_000;
    const BANKRUPT: Wallet = { ...EMPTY_WALLET, isBankruptToday: true };

    /** Hears of the bankruptcy from a table whose clock is this far ahead. */
    async function bankruptAt(now: number, aheadMs = 0) {
      vi.setSystemTime(now);
      const { connection } = await connect();
      latestSocket().open();
      latestSocket().receive({ ...SNAPSHOT, sentAt: Date.now() + aheadMs });
      const wallets = await walletsHeard(connection);
      latestSocket().receive({ kind: "wallet", wallet: BANKRUPT });
      return wallets;
    }

    it("can go bankrupt again after midnight UTC", async () => {
      const wallets = await bankruptAt(EVENING);

      await pass(2 * HOUR_MS);

      expect(wallets).toEqual([BANKRUPT, EMPTY_WALLET]);
    });

    it("can when the clocks are a fraction of a millisecond apart", async () => {
      const wallets = await bankruptAt(EVENING, 0.5);

      await pass(2 * HOUR_MS);

      expect(wallets).toEqual([BANKRUPT, EMPTY_WALLET]);
    });

    it("can't before then", async () => {
      const wallets = await bankruptAt(EVENING);

      await pass(2 * HOUR_MS - HEARTBEAT_MS);

      expect(wallets).toEqual([BANKRUPT]);
    });

    it("goes by the table's midnight, not the page's", async () => {
      const wallets = await bankruptAt(EVENING, HOUR_MS);

      await pass(HOUR_MS);

      expect(wallets).toEqual([BANKRUPT, EMPTY_WALLET]);
    });

    it("is told as the tab wakes when the device slept through midnight", async () => {
      const wallets = await bankruptAt(EVENING);
      vi.setSystemTime(EVENING + 3 * HOUR_MS);

      document.dispatchEvent(new Event("visibilitychange"));

      expect(wallets).toEqual([BANKRUPT, EMPTY_WALLET]);
    });

    it("can after midnight when a listener threw on the wallet", async () => {
      vi.setSystemTime(EVENING);
      const listen = vi.spyOn(FakeSocket.prototype, "addEventListener");
      const { connection } = await online();
      const hearMessage = listen.mock.calls.find(
        ([type]) => type === "message",
      )?.[1];
      listen.mockRestore();
      const bug = new Error("A bug in the wallet's badge");
      const listener = vi.fn<(wallet: Wallet) => void>();
      listener.mockImplementationOnce(() => {
        throw bug;
      });
      connection.subscribeWallet(listener);
      await settle();
      const data = JSON.stringify({ kind: "wallet", wallet: BANKRUPT });
      // Not through the socket: Node reports a throw inside dispatchEvent as uncaught.
      expect(() => {
        if (typeof hearMessage === "function") {
          hearMessage(new MessageEvent("message", { data }));
        }
      }).toThrow(bug);

      await pass(2 * HOUR_MS);

      expect(listener).toHaveBeenLastCalledWith(EMPTY_WALLET);
    });

    it("can when midnight falls between two reads of the clock", async () => {
      const midnight = EVENING + 2 * HOUR_MS;
      vi.setSystemTime(midnight - 1);
      const { connection } = await online();
      const wallets = await walletsHeard(connection);
      const now = vi
        .spyOn(Date, "now")
        .mockReturnValue(midnight)
        .mockReturnValueOnce(midnight - 1);

      latestSocket().receive({ kind: "wallet", wallet: BANKRUPT });

      expect(wallets.at(-1)).toEqual(EMPTY_WALLET);
      now.mockRestore();
    });
  });

  it("isn't a message about the game", async () => {
    const { messages } = await online();

    latestSocket().receive({ kind: "wallet", wallet: EMPTY_WALLET });

    expect(messages).toMatchObject([SNAPSHOT]);
  });
});

describe("a browser that can't sign in", () => {
  it("is told at once, and nothing tries again", async () => {
    signIn.mockResolvedValue("unsupported");

    const { statuses } = await connect();
    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(signIn).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(["unsupportedBrowser"]);
  });
});

describe("a player who signed out", () => {
  beforeEach(() => {
    signIn.mockResolvedValue("signedOut");
  });

  it("is told at once, and nothing tries again", async () => {
    const { statuses } = await connect();
    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(signIn).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(["signedOut"]);
  });

  it("can go on as a guest", async () => {
    const { connection, statuses } = await connect();
    signIn.mockResolvedValue("signedIn");

    connection.reconnect();
    await settle();
    bringUp(latestSocket());

    expect(statuses).toEqual(["signedOut", "connecting", "online"]);
  });
});

describe("a banned player", () => {
  beforeEach(() => {
    signIn.mockResolvedValue("banned");
  });

  it("is told at once, and nothing tries again", async () => {
    const { statuses } = await connect();
    win.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(signIn).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(["banned"]);
  });

  it("can try again once they're unbanned", async () => {
    const { connection, statuses } = await connect();
    signIn.mockResolvedValue("signedIn");

    connection.reconnect();
    await settle();
    bringUp(latestSocket());

    expect(statuses).toEqual(["banned", "connecting", "online"]);
  });
});

describe("a socket that keeps dropping", () => {
  it("is tried less and less often, even with a snapshot each time", async () => {
    const minutes = 10;
    await connect();

    for (let second = 0; second < minutes * 60; second += 1) {
      if (latestSocket().readyState === FakeSocket.CONNECTING) {
        bringUp(latestSocket());
        latestSocket().closeWith(ABNORMAL_CLOSURE);
      }
      await vi.advanceTimersByTimeAsync(1000);
    }

    expect(FakeSocket.opened.length).toBeLessThan(
      (minutes * 60_000) / MAX_RETRY_MS + 6,
    );
  });
});

describe("a listener that throws", () => {
  it("starts again from a new snapshot", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { connection, statuses } = await connect();
    const bug = new Error("A bug in the scene");
    const listener = vi.fn<() => void>().mockImplementationOnce(() => {
      throw bug;
    });
    connection.subscribe(listener);
    await settle();

    bringUp(latestSocket());
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    bringUp(latestSocket());

    expect(statuses).toEqual(["connecting", "reconnecting", "online"]);
    expect(log).toHaveBeenCalledExactlyOnceWith(bug);
    log.mockRestore();
  });

  it("waits longer each time it goes on throwing", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { connection } = await connect();
    connection.subscribe(() => {
      throw new Error("A bug in the scene");
    });
    await settle();
    bringUp(latestSocket());
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    bringUp(latestSocket());
    const openedBefore = FakeSocket.opened.length;

    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect(FakeSocket.opened).toHaveLength(openedBefore);
    log.mockRestore();
  });
});

async function onReconnecting(
  connection: TableConnection,
  act: () => void,
): Promise<void> {
  connection.subscribeStatus((status) => {
    if (status === "reconnecting") {
      act();
    }
  });
  await settle();
}

describe("a status listener on a lost connection", () => {
  it("doesn't stop the next try when it throws", async () => {
    const { connection } = await connect();
    const bug = new Error("A bug in the status");
    await onReconnecting(connection, () => {
      throw bug;
    });
    await expect(
      vi.advanceTimersByTimeAsync(HEARTBEAT_TIMEOUT_MS),
    ).rejects.toThrow(bug);

    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect(FakeSocket.opened).toHaveLength(2);
  });

  it("stops the next try when it closes the connection", async () => {
    const { connection } = await connect();
    await onReconnecting(connection, () => connection.close());

    latestSocket().closeWith(ABNORMAL_CLOSURE);
    await vi.advanceTimersByTimeAsync(MAX_RETRY_MS);

    expect(signIn).toHaveBeenCalledTimes(1);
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
    expect(statuses.at(-1)).toBe("checkFailed");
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

/** Online, with something current to tell every kind of listener. */
async function withEverythingIn(): Promise<TableConnection> {
  const { connection } = await online();
  latestSocket().receive({ kind: "wallet", wallet: EMPTY_WALLET });
  latestSocket().receive({ kind: "names", names: [] });
  return connection;
}

describe.each([
  {
    kind: "message",
    subscribe: (connection: TableConnection, listener: () => void) =>
      connection.subscribe(listener),
  },
  {
    kind: "wallet",
    subscribe: (connection: TableConnection, listener: () => void) =>
      connection.subscribeWallet(listener),
  },
  {
    kind: "names",
    subscribe: (connection: TableConnection, listener: () => void) =>
      connection.subscribeNames(listener),
  },
  {
    kind: "status",
    subscribe: (connection: TableConnection, listener: () => void) =>
      connection.subscribeStatus(listener),
  },
])("a $kind listener", ({ subscribe }) => {
  it("hears nothing when it subscribes after close", async () => {
    const connection = await withEverythingIn();
    const listener = vi.fn();
    connection.close();

    subscribe(connection, listener);
    await settle();

    expect(listener).not.toHaveBeenCalled();
  });
});
