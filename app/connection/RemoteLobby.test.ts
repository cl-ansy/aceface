import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRemoteLobby } from "@/connection/RemoteLobby";
import {
  FIRST_RETRY_MS,
  HEARTBEAT_MS,
  MAX_RETRY_MS,
} from "@/connection/serverSocket";
import type {
  ConnectionStatus,
  LobbyRefusal,
} from "@/connection/TableConnection";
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

beforeEach(() => {
  vi.useFakeTimers();
  stubWebSocket();
  signIn = vi.fn(() => Promise.resolve<SignInResult>("signedIn"));
});

afterEach(() => {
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
  const views: Array<LobbyView> = [];
  const statuses: Array<ConnectionStatus> = [];
  const refusals: Array<LobbyRefusal> = [];
  connection.subscribe((view) => views.push(view));
  connection.subscribeStatus((status) => statuses.push(status));
  connection.subscribeRefusals((refusal) => refusals.push(refusal));
  await settle();
  return { connection, views, statuses, refusals };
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

/** Asked for any lobby, and in the one the server picked. */
async function placed(random?: () => number) {
  const lobbyConnection = await enter(null, random);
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

  it("leaves its lobby once another lets it in", async () => {
    const { connection } = await placed();
    const left = latestSocket();
    connection.enter(ASKED);
    await settle();
    const before = left.readyState;

    bringUp(lobby(ASKED));

    expect([pathsAsked().at(-1), before, left.readyState]).toEqual([
      `/lobby/${ASKED}/socket`,
      FakeSocket.OPEN,
      FakeSocket.CLOSING,
    ]);
  });

  it("goes on hearing from its lobby until then", async () => {
    const { connection, views } = await placed();
    const here = latestSocket();
    connection.enter(ASKED);
    await settle();

    here.receive(lobby(PLACED, ["ada lovelace"]));

    expect(views.at(-1)).toEqual(lobby(PLACED, ["ada lovelace"]));
  });

  it.each([
    ["the one it's still in", PLACED],
    ["any", null],
  ])("calls off another lobby for %s", async (_name, code) => {
    const { connection, statuses } = await placed();
    connection.enter(ASKED);
    await settle();
    const calledOff = latestSocket();

    connection.enter(code);
    await settle();

    expect([calledOff.readyState, statuses.at(-1)]).toEqual([
      FakeSocket.CLOSING,
      "online",
    ]);
    expect(FakeSocket.opened).toHaveLength(2);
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

    expect(pathsAsked().at(-1)).toBe(`/lobby/${ASKED}/socket`);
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

/** Lets the time any retry would take go by. */
async function waitLong(): Promise<void> {
  await vi.advanceTimersByTimeAsync(10 * MAX_RETRY_MS);
}

describe.each([
  ["full", LOBBY_CLOSE_CODES.full, "lobbyFull"],
  ["gone", LOBBY_CLOSE_CODES.closed, "lobbyGone"],
] as const)("a lobby that's %s", (_name, closeCode, refusal) => {
  it("is where it stops when it's in no other", async () => {
    const { statuses } = await enter(ASKED);

    latestSocket().closeWith(closeCode);
    await waitLong();

    expect(statuses).toEqual(["connecting", refusal]);
    expect(FakeSocket.opened).toHaveLength(1);
  });

  it("is where it stops when that's the one it was in", async () => {
    const { statuses, refusals } = await placed();
    latestSocket().closeWith(ABNORMAL_CLOSURE);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    latestSocket().closeWith(closeCode);
    await waitLong();

    expect([statuses.at(-1), refusals]).toEqual([refusal, []]);
    expect(FakeSocket.opened).toHaveLength(2);
  });

  it("leaves it in the lobby it asked from", async () => {
    const { connection, statuses, refusals } = await placed();
    const here = latestSocket();
    connection.enter(ASKED);
    await settle();

    latestSocket().closeWith(closeCode);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect([here.readyState, statuses, refusals]).toEqual([
      FakeSocket.OPEN,
      ["connecting", "online", "connecting", "online"],
      [refusal],
    ]);
    expect(FakeSocket.opened).toHaveLength(2);
  });

  it("is where it stops when the one it asked from has turned it away too", async () => {
    const { connection, statuses, refusals } = await placed();
    const here = latestSocket();
    connection.enter(ASKED);
    await settle();
    here.closeWith(LOBBY_CLOSE_CODES.closed);

    latestSocket().closeWith(closeCode);
    await waitLong();

    expect([statuses.at(-1), refusals]).toEqual([refusal, []]);
  });

  it.each([
    ["it", ASKED, `/lobby/${ASKED}/socket`],
    ["another", PLACED, `/lobby/${PLACED}/socket`],
    ["any", null, "/lobby/socket"],
  ])("doesn't keep it from asking for %s", async (_which, code, path) => {
    const { connection } = await enter(ASKED);
    latestSocket().closeWith(closeCode);

    connection.enter(code);
    await settle();

    expect(pathsAsked()).toEqual([`/lobby/${ASKED}/socket`, path]);
  });
});

it("keeps trying for a lobby it can't reach, in the one it asked from", async () => {
  const { connection, statuses, refusals } = await placed();
  const here = latestSocket();
  connection.enter(ASKED);
  await settle();

  latestSocket().closeWith(ABNORMAL_CLOSURE);
  await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

  expect([here.readyState, statuses.at(-1), refusals]).toEqual([
    FakeSocket.OPEN,
    "reconnecting",
    [],
  ]);
  expect(pathsAsked().slice(1)).toEqual([
    `/lobby/${ASKED}/socket`,
    `/lobby/${ASKED}/socket`,
  ]);
});

describe.each([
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

  it("asks for the lobby the player was placed in, not any", async () => {
    await placed();

    latestSocket().closeWith(code);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);

    expect(pathsAsked()).toEqual(["/lobby/socket", `/lobby/${PLACED}/socket`]);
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
