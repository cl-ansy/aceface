import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRemoteLobby } from "@/connection/RemoteLobby";
import type { LobbyConnection } from "@/connection/RemoteLobby";
import {
  FIRST_RETRY_MS,
  HEARTBEAT_MS,
  MAX_RETRY_MS,
} from "@/connection/serverSocket";
import type { ConnectionStatus } from "@/connection/TableConnection";
import { FakeDocument } from "@/connection/testing/fakeDocument";
import {
  FakeSocket,
  latestSocket,
  stubWebSocket,
} from "@/connection/testing/fakeSocket";
import type { SignInResult } from "@/session/guestSession";

import { LOBBY_CLOSE_CODES } from "../../apiContract.ts";
import type { LobbyView } from "../../apiContract.ts";

const ASKED = "K7M2QX";
const PLACED = "ABC234";
const POLICY_VIOLATION = 1008;
const ABNORMAL_CLOSURE = 1006;
/** With this, a wait is as long as its backoff allows. */
const LONGEST_WAIT = 1;

let signIn: ReturnType<typeof vi.fn<() => Promise<SignInResult>>>;
let connections: Array<LobbyConnection>;

beforeEach(() => {
  vi.useFakeTimers();
  stubWebSocket();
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

function lobby(code: string, people: ReadonlyArray<string> = []): LobbyView {
  return {
    kind: "lobby",
    code,
    people,
    tables: [
      {
        name: `${code}-blackjack-1`,
        game: "blackjack",
        minBetCents: 100,
        seats: 7,
        phase: null,
        isClosing: false,
        taken: [],
      },
    ],
  };
}

async function connect(random = () => LONGEST_WAIT) {
  const connection = createRemoteLobby({
    origin: "https://gambaly.com",
    session: { signIn },
    win: Object.assign(new EventTarget(), { document: new FakeDocument() }),
    random,
  });
  connections.push(connection);
  const views: Array<LobbyView> = [];
  const statuses: Array<ConnectionStatus> = [];
  connection.subscribe((view) => views.push(view));
  connection.subscribeStatus((status) => statuses.push(status));
  await settle();
  return { connection, views, statuses };
}

async function enter(code: string | null, random?: () => number) {
  const lobbyConnection = await connect(random);
  lobbyConnection.connection.enter(code);
  await settle();
  return lobbyConnection;
}

function bringUp(view: LobbyView): void {
  latestSocket().open();
  latestSocket().receive("pong");
  latestSocket().receive(view);
}

/** Asked for one lobby, and in the one the server picked. */
async function placed(random?: () => number) {
  const lobbyConnection = await enter(ASKED, random);
  bringUp(lobby(PLACED));
  return lobbyConnection;
}

function pathsAsked(): ReadonlyArray<string> {
  return FakeSocket.opened.map(({ url }) =>
    url.replace("wss://gambaly.com", ""),
  );
}

describe("entering a lobby", () => {
  it("connects to nothing before it's asked to", async () => {
    await connect();

    expect(signIn).not.toHaveBeenCalled();
  });

  it.each([
    ["the one it's given", ASKED, `/lobby/${ASKED}/socket`],
    ["any for null", null, "/lobby/socket"],
  ])("asks for %s", async (_name, code, path) => {
    await enter(code);

    expect(pathsAsked()).toEqual([path]);
  });

  it("opens no socket until the player is signed in", async () => {
    const { promise, resolve } = Promise.withResolvers<SignInResult>();
    signIn.mockReturnValue(promise);
    await enter(ASKED);
    const openedBefore = FakeSocket.opened.length;

    resolve("signedIn");
    await settle();

    expect([openedBefore, FakeSocket.opened.length]).toEqual([0, 1]);
  });

  it("is online once the lobby has said how it is", async () => {
    const { statuses } = await placed();

    expect(statuses).toEqual(["connecting", "online"]);
  });

  it.each([
    ["the lobby it's in", PLACED],
    ["any lobby", null],
  ])("keeps its socket when it's asked for %s", async (_name, code) => {
    const { connection } = await placed();

    connection.enter(code);
    await settle();

    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("leaves its lobby for another", async () => {
    const { connection } = await placed();
    const left = latestSocket();

    connection.enter(ASKED);
    await settle();

    expect([left.readyState, pathsAsked().at(-1)]).toEqual([
      FakeSocket.CLOSING,
      `/lobby/${ASKED}/socket`,
    ]);
  });

  it("goes to the last one asked for when that comes during a sign-in", async () => {
    const { promise, resolve } = Promise.withResolvers<SignInResult>();
    signIn.mockReturnValueOnce(promise);
    const { connection } = await enter(null);

    connection.enter(ASKED);
    resolve("signedIn");
    await settle();

    expect(pathsAsked()).toEqual([`/lobby/${ASKED}/socket`]);
  });

  it("doesn't wait out a lost connection for another lobby", async () => {
    const { connection } = await placed();
    latestSocket().closeWith(ABNORMAL_CLOSURE);

    connection.enter(ASKED);
    await settle();
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect(FakeSocket.opened).toHaveLength(2);
  });

  it("isn't online when what hears of the lobby goes to another", async () => {
    const { connection, statuses } = await enter(ASKED);
    connection.subscribe(({ code }) => {
      if (code === PLACED) {
        connection.enter(ASKED);
      }
    });
    await settle();

    bringUp(lobby(PLACED));
    await settle();

    expect(statuses).toEqual(["connecting"]);
  });
});

describe("what the lobby sends", () => {
  it("replaces all it sent before", async () => {
    const { views } = await placed();

    latestSocket().receive(lobby(PLACED, ["ada lovelace"]));

    expect(views).toEqual([lobby(PLACED), lobby(PLACED, ["ada lovelace"])]);
  });

  it("is known to a late listener while the connection is down", async () => {
    const { connection } = await placed();
    latestSocket().closeWith(ABNORMAL_CLOSURE);
    const late: Array<LobbyView> = [];

    connection.subscribe((view) => late.push(view));
    await settle();

    expect(late).toEqual([lobby(PLACED)]);
  });

  it.each([
    ["isn't JSON", "{"],
    ["has no tables", { kind: "lobby", code: PLACED, people: [] }],
  ])("drops the socket when it %s", async (_name, unreadable) => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { statuses } = await placed();
    const socket = latestSocket();

    socket.receive(unreadable);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect([socket.readyState, statuses.at(-1)]).toEqual([
      FakeSocket.CLOSING,
      "reconnecting",
    ]);
    expect(FakeSocket.opened).toHaveLength(2);
    log.mockRestore();
  });
});

it("ignores a kind it doesn't know", async () => {
  const { views, statuses } = await placed();

  latestSocket().receive({ kind: "chat", text: "Hello" });
  await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

  expect([views.length, statuses.at(-1)]).toEqual([1, "online"]);
  expect(FakeSocket.opened).toHaveLength(1);
});

describe("a lobby opened in too many tabs", () => {
  it("stops, and nothing tries again", async () => {
    const { statuses } = await placed();

    latestSocket().closeWith(LOBBY_CLOSE_CODES.replaced);
    await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);

    expect(statuses.at(-1)).toBe("openedElsewhere");
    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("comes back to its lobby when asked to", async () => {
    const { connection } = await placed();
    latestSocket().closeWith(LOBBY_CLOSE_CODES.replaced);

    connection.reconnect();
    await settle();

    expect(pathsAsked().at(-1)).toBe(`/lobby/${PLACED}/socket`);
  });

  it("waits for that before it goes to another", async () => {
    const { connection } = await placed();
    latestSocket().closeWith(LOBBY_CLOSE_CODES.replaced);
    connection.enter(ASKED);
    await settle();
    const openedBefore = FakeSocket.opened.length;

    connection.reconnect();
    await settle();

    expect([openedBefore, pathsAsked().at(-1)]).toEqual([
      1,
      `/lobby/${ASKED}/socket`,
    ]);
  });
});

describe.each([
  ["a lobby that's gone", LOBBY_CLOSE_CODES.closed],
  ["a session that ended", POLICY_VIOLATION],
  ["a refused or lost connection", ABNORMAL_CLOSURE],
])("%s", (_name, code) => {
  it.each([
    ["half", 0],
    ["all", LONGEST_WAIT],
  ])("tries again after %s of the wait, by chance", async (_part, chance) => {
    await placed(() => chance);
    const closedAt = Date.now();

    latestSocket().closeWith(code);
    while (FakeSocket.opened.length === 1) {
      await vi.advanceTimersToNextTimerAsync();
    }

    expect(Date.now() - closedAt).toBe((FIRST_RETRY_MS * (1 + chance)) / 2);
  });

  it("asks who the player is before the next socket", async () => {
    await placed();
    const { promise } = Promise.withResolvers<SignInResult>();
    signIn.mockReturnValue(promise);

    latestSocket().closeWith(code);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect([signIn.mock.calls.length, FakeSocket.opened.length]).toEqual([
      2, 1,
    ]);
  });

  it("asks for the lobby the player was placed in, not the one first asked for", async () => {
    await placed();

    latestSocket().closeWith(code);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect(pathsAsked()).toEqual([
      `/lobby/${ASKED}/socket`,
      `/lobby/${PLACED}/socket`,
    ]);
  });
});

it("asks again for the lobby it never got into", async () => {
  await enter(ASKED);

  latestSocket().closeWith(ABNORMAL_CLOSURE);
  await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

  expect(pathsAsked()).toEqual([
    `/lobby/${ASKED}/socket`,
    `/lobby/${ASKED}/socket`,
  ]);
});

it("sends nothing but pings", async () => {
  await placed();

  await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);

  expect(new Set(latestSocket().sent)).toEqual(new Set(["ping"]));
});

describe("close", () => {
  it("closes the socket", async () => {
    const { connection } = await placed();

    connection.close();

    expect(latestSocket().readyState).toBe(FakeSocket.CLOSING);
  });

  it("leaves no timer behind", async () => {
    const { connection } = await placed();

    connection.close();

    expect(vi.getTimerCount()).toBe(0);
  });
});
