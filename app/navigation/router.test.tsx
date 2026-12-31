// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { RouterProvider } from "@tanstack/react-router";
import { createStore, Provider } from "jotai";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { AccountDialog } from "@/account/AccountDialog";
import type {
  ConnectionStatus,
  LobbyRefusal,
} from "@/connection/TableConnection";
import { fakeLobby, lobbyView } from "@/connection/testing/fakeLobby";
import { fakeWindow } from "@/connection/testing/fakeWindow";
import { createPlaceOpener, openTableAtom } from "@/navigation/openTable";
import { createTableRouter, TRAVERSAL_TIMEOUT_MS } from "@/navigation/router";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import { bindLobby } from "@/state/bindLobby";
import { rejectionAtom, switchTableAtom } from "@/state/blackjackAtoms";
import { seatTableAtom } from "@/state/lobby";
import { sharedRoulette } from "@/state/testing/rouletteTable";
import {
  BALANCE_CENTS,
  bet,
  fakeClock,
  LANDED_MS,
  LANDED_SOON_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

import { API_PATHS, AUTH_BASE_PATH, AUTH_PATHS } from "../../apiContract.ts";
import type { OpenLobby } from "../../apiContract.ts";

const OTHER_TABLE = "ABC234";
const OTHER_PATH = "/t/ABC234";
const MAIN_PATH = "/t/blackjack";
const LOBBY = "K7M2QX";
const LOBBY_PATH = "/l/K7M2QX";
const OTHER_LOBBY = "XYZ789";
const OTHER_LOBBY_PATH = "/l/XYZ789";
const LOBBY_TABLE = "K7M2QX-blackjack-1";
const LOBBY_TABLE_PATH = "/l/K7M2QX/blackjack";
/** Longer than two taps are apart. */
const BACK_MS = 5;

vi.hoisted(() => vi.resetModules());
vi.mock("@/scene/Canvas", () => ({ default: () => null }));

afterAll(() => vi.resetModules());

fakeClock();

let router: ReturnType<typeof createTableRouter> | null = null;

beforeEach(() => {
  history.replaceState(null, "", MAIN_PATH);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  router?.history.destroy();
  router = null;
});

/** Lets the router and the browser's history finish what they've started. */
async function settle(): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(100));
}

/** A tab whose first page is this store's table, with every table it opens, oldest first. */
async function openTab({
  store,
}: Pick<ReturnType<typeof sharedTable>, "store">) {
  const opened: Array<string | null> = [];
  const made = createTableRouter(store, ({ table }) => {
    if (opened.at(-1) !== table) {
      opened.push(table);
    }
  });
  router = made;
  render(
    <Provider store={store}>
      <RouterProvider router={made} />
    </Provider>,
  );
  await settle();
  return {
    opened,
    async press(move: "back" | "forward") {
      history[move]();
      await settle();
    },
  };
}

/** You've come from the main table to one where you have no seat. */
async function atSecondTable() {
  const table = sharedTable({ seats: [5], you: null });
  const tab = await openTab(table);
  table.store.set(switchTableAtom, OTHER_TABLE);
  await settle();
  return { ...table, ...tab };
}

/** The same, and you've sat down there. */
async function seatedAtSecondTable() {
  const table = await atSecondTable();
  table.seatYou(YOU);
  table.report(0);
  table.wait(LANDED_MS);
  return table;
}

it("opens the table at the tab's address", async () => {
  const { opened } = await openTab(sharedTable({ seats: [5], you: null }));

  expect(opened).toEqual(["main"]);
});

it("opens a table for an address with a broken escape", async () => {
  history.replaceState(null, "", "/t/%");

  const { opened } = await openTab(sharedTable({ seats: [5], you: null }));

  expect(opened).toEqual(["%"]);
});

it("changes the address and opens the table you switch to", async () => {
  const { opened } = await atSecondTable();

  expect([location.pathname, opened]).toEqual([
    OTHER_PATH,
    ["main", OTHER_TABLE],
  ]);
});

it("opens the last table on Back with no seat to leave", async () => {
  const { opened, press } = await atSecondTable();

  await press("back");

  expect([location.pathname, opened.at(-1)]).toEqual([MAIN_PATH, "main"]);
});

it("keeps the address on Back with a bet out", async () => {
  const { opened, press, play, wait } = await seatedAtSecondTable();
  play(bet(YOU));
  wait(LANDED_MS);

  await press("back");

  expect([location.pathname, opened.at(-1)]).toEqual([OTHER_PATH, OTHER_TABLE]);
});

it("says what's in the way of Back", async () => {
  const { store, press, play, wait } = await seatedAtSecondTable();
  play(bet(YOU));
  wait(LANDED_MS);

  await press("back");

  expect(store.get(rejectionAtom)?.reason).toBe("handInTheWay");
});

it("says it again the next time", async () => {
  const { store, press, play, wait } = await seatedAtSecondTable();
  play(bet(YOU));
  wait(LANDED_MS);
  await press("back");
  const first = store.get(rejectionAtom)?.id ?? 0;

  await press("back");

  expect(store.get(rejectionAtom)?.id).toBe(first + 1);
});

it("holds Back while the ball rolls", async () => {
  const table = sharedRoulette();
  history.replaceState({ __TSR_index: 0, key: "first" }, "", "/");
  history.pushState({ __TSR_index: 1, key: "second" }, "", "/t/roulette");
  const { press } = await openTab(table);
  await table.otherBets();
  await table.lock();

  await press("back");

  expect([location.pathname, table.store.get(rejectionAtom)?.reason]).toEqual([
    "/t/roulette",
    "ballRolling",
  ]);
});

it("leaves your seat on Back, with the address where it was", async () => {
  const { connection, press } = await seatedAtSecondTable();

  await press("back");

  expect([location.pathname, vi.mocked(connection.send).mock.calls]).toEqual([
    OTHER_PATH,
    [[YOU, { type: "leave" }]],
  ]);
});

it("calls off a sign-out that waits for your money", async () => {
  const user = {
    id: "player-1",
    email: "ada@example.com",
    name: "ada",
    canPickName: false,
  };
  const request = vi.fn<typeof fetch>((path) =>
    Promise.resolve(
      Response.json(
        path === API_PATHS.me ? { user, tableId: null, balanceCents: 0 } : {},
      ),
    ),
  );
  vi.stubGlobal("fetch", request);
  vi.spyOn(location, "reload").mockReturnValue();
  const { store, press, play, report, wait } = await seatedAtSecondTable();
  store.set(accountAtom, user);
  store.set(accountDialogAtom, true);
  render(
    <Provider store={store}>
      <AccountDialog />
    </Provider>,
  );
  await act(() => vi.dynamicImportSettled());
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Leave seat and sign out" }),
  );
  play({ type: "leave", seat: YOU });
  wait(LANDED_SOON_MS);
  await settle();

  await press("back");
  report(BALANCE_CENTS);
  wait(LANDED_SOON_MS);
  await settle();

  expect(location.pathname).toBe(MAIN_PATH);
  expect(request).not.toHaveBeenCalledWith(
    `${AUTH_BASE_PATH}${AUTH_PATHS.signOut}`,
    expect.anything(),
  );
});

it("goes back once your wallet has the money", async () => {
  const { opened, press, play, report, wait } = await seatedAtSecondTable();
  await press("back");

  play({ type: "leave", seat: YOU });
  report(BALANCE_CENTS);
  wait(LANDED_SOON_MS);
  await settle();

  expect([location.pathname, opened.at(-1)]).toEqual([MAIN_PATH, "main"]);
});

it("leaves once for two Backs", async () => {
  const { connection, press } = await seatedAtSecondTable();
  await press("back");

  await press("back");

  expect(connection.send).toHaveBeenCalledOnce();
});

it("goes forward once your wallet has the money", async () => {
  const table = await atSecondTable();
  await table.press("back");
  table.seatYou(YOU);
  table.report(0);
  table.wait(LANDED_MS);
  await table.press("forward");
  const heldAt = location.pathname;

  table.play({ type: "leave", seat: YOU });
  table.report(BALANCE_CENTS);
  table.wait(LANDED_SOON_MS);
  await settle();

  expect([heldAt, location.pathname]).toEqual([MAIN_PATH, OTHER_PATH]);
});

async function emptyGame() {
  return { Page: () => null, start: () => () => undefined };
}

/** A tab with a lobby, at this address or the one it's at, and tables that do nothing. A table outside the lobby opens only when it's the one with your credits. */
async function lobbyTab(path?: string, seatTable: string | null = null) {
  if (path !== undefined) {
    history.replaceState(null, "", path);
  }
  const store = createStore();
  store.set(seatTableAtom, seatTable);
  const lobby = fakeLobby();
  bindLobby(store, lobby.connection);
  const made = createTableRouter(
    store,
    createPlaceOpener({
      store,
      win: fakeWindow("https://gambaly.com").win,
      access: { session: { signIn: vi.fn() }, lookUp: vi.fn() },
      starts: { blackjack: emptyGame, roulette: emptyGame },
      isNewVersionOut: () => false,
      reload: vi.fn(),
    }),
  );
  router = made;
  render(
    <Provider store={store}>
      <RouterProvider router={made} />
    </Provider>,
  );
  await settle();
  return {
    connection: lobby.connection,
    async send(code: string) {
      act(() => lobby.send(lobbyView(code)));
      await settle();
    },
    async status(status: ConnectionStatus) {
      act(() => lobby.status(status));
      await settle();
    },
    async refuse(refusal: LobbyRefusal) {
      act(() => lobby.refuse(refusal));
      await settle();
    },
    async go(table: string | null, lobby: string | null = null) {
      store.set(switchTableAtom, table, { lobby });
      await settle();
    },
    /** Picks a table as fast as taps come, which is a task apart. */
    async tap(table: string | null, taps: number) {
      for (let tap = 0; tap < taps; tap += 1) {
        store.set(switchTableAtom, table);
        await vi.advanceTimersByTimeAsync(0);
      }
      await settle();
    },
    async back() {
      history.back();
      await settle();
    },
    /** The address, and the table that's open, null for the lobby. */
    at: () => [location.pathname, store.get(openTableAtom)?.table],
  };
}

describe("the lobby's address", () => {
  it("takes the root's place in the history", async () => {
    const entries = history.length;
    const { send, at } = await lobbyTab("/");

    await send(LOBBY);

    expect([at(), history.length]).toEqual([[LOBBY_PATH, null], entries]);
  });

  it("stays the link's when its lobby turns you away", async () => {
    const { status, at } = await lobbyTab("/l/XYZ789/roulette");

    await status("lobbyFull");

    expect(at()).toEqual(["/l/XYZ789/roulette", null]);
  });

  it("is the root's when you ask for any lobby after that", async () => {
    const { connection, status, go, at } = await lobbyTab(OTHER_LOBBY_PATH);
    await status("lobbyGone");

    await go(null);

    expect(at()).toEqual(["/", null]);
    expect(connection.enter).toHaveBeenLastCalledWith(null);
  });

  it("is where leaving a table leads when the lobby won't have you back", async () => {
    const { connection, send, status, go, at } =
      await lobbyTab(LOBBY_TABLE_PATH);
    await send(LOBBY);
    await status("lobbyFull");

    await go(null);

    expect(at()).toEqual([LOBBY_PATH, null]);
    expect(connection.enter).toHaveBeenLastCalledWith(LOBBY);
  });

  it("is a table's when you go to it", async () => {
    const { send, go, at } = await lobbyTab("/");
    await send(LOBBY);

    await go(LOBBY_TABLE);

    expect(at()).toEqual([LOBBY_TABLE_PATH, LOBBY_TABLE]);
  });

  it.each([
    ["its table", LOBBY_TABLE, LOBBY_TABLE_PATH],
    ["a table with a code", OTHER_TABLE, OTHER_PATH],
    ["another lobby's table", "XYZ789-blackjack-1", "/l/XYZ789/blackjack"],
  ])(
    "gets one entry for %s, however often it's tapped",
    async (_name, table, path) => {
      const { send, tap } = await lobbyTab("/", table);
      await send(LOBBY);
      const entries = history.length;

      await tap(table, 3);

      expect([location.pathname, history.length]).toEqual([path, entries + 1]);
    },
  );

  it("is where Back leads from its table", async () => {
    const { send, go, back, at } = await lobbyTab("/");
    await send(LOBBY);
    await go(LOBBY_TABLE);

    await back();

    expect(at()).toEqual([LOBBY_PATH, null]);
  });

  it("adds no entry as you leave a table you went to from it", async () => {
    const { send, go, at } = await lobbyTab("/");
    await send(LOBBY);
    await go(LOBBY_TABLE);
    const entries = history.length;

    await go(null);

    expect([at(), history.length]).toEqual([[LOBBY_PATH, null], entries]);
  });

  it("is where two presses to leave a table lead, though going back takes a while", async () => {
    const { send, go, tap, at } = await lobbyTab("/");
    await send(OTHER_LOBBY);
    await go(null, LOBBY);
    await send(LOBBY);
    await go(LOBBY_TABLE);
    const back = history.back.bind(history);
    vi.spyOn(history, "back").mockImplementation(() => {
      setTimeout(back, BACK_MS);
    });

    await tap(null, 2);

    expect(at()).toEqual([LOBBY_PATH, null]);
  });

  it("is where leaving a table leads when going back led nowhere", async () => {
    const { send, go, at } = await lobbyTab("/");
    await send(LOBBY);
    await go(LOBBY_TABLE);
    vi.spyOn(history, "back").mockImplementationOnce(() => undefined);

    await go(null);
    await act(() => vi.advanceTimersByTimeAsync(TRAVERSAL_TIMEOUT_MS));

    expect(at()).toEqual([LOBBY_PATH, null]);
  });

  it("is where leaving its table leads when the entry before has become another lobby's", async () => {
    history.replaceState(
      { __TSR_index: 0, key: "first" },
      "",
      OTHER_LOBBY_PATH,
    );
    history.pushState(
      { __TSR_index: 1, key: "second", fromLobby: LOBBY },
      "",
      LOBBY_TABLE_PATH,
    );
    const { connection, send, go, at } = await lobbyTab();
    await send(LOBBY);

    await go(null);

    expect(at()).toEqual([LOBBY_PATH, null]);
    expect(connection.enter).toHaveBeenLastCalledWith(LOBBY);
  });

  it("is where leaving leads from a table you opened by its link", async () => {
    const { send, go, at } = await lobbyTab(LOBBY_TABLE_PATH);
    await send(LOBBY);

    await go(null);

    expect(at()).toEqual([LOBBY_PATH, null]);
  });
});

describe("another lobby", () => {
  it("changes the address, and Back returns to the one you came from", async () => {
    const { connection, send, go, back } = await lobbyTab("/");
    await send(LOBBY);
    await go(null, OTHER_LOBBY);
    await send(OTHER_LOBBY);
    const wentTo = location.pathname;

    await back();

    expect([wentTo, location.pathname]).toEqual([OTHER_LOBBY_PATH, LOBBY_PATH]);
    expect(connection.enter).toHaveBeenLastCalledWith(LOBBY);
  });

  it("opens its table when that's all it has", async () => {
    const { send, go, at } = await lobbyTab("/");
    await send(LOBBY);
    await go("XYZ789-blackjack-1", OTHER_LOBBY);

    await send(OTHER_LOBBY);

    expect(at()).toEqual(["/l/XYZ789/blackjack", "XYZ789-blackjack-1"]);
  });

  it("is where leaving its table leads, whichever lobby you came from", async () => {
    const { send, go, at } = await lobbyTab("/");
    await send(LOBBY);
    await go("XYZ789-blackjack-1", OTHER_LOBBY);
    await send(OTHER_LOBBY);

    await go(null);

    expect(at()).toEqual([OTHER_LOBBY_PATH, null]);
  });

  it("gives its address back when it turns you away, and Back leads out of the lobby you're in", async () => {
    const { send, go, refuse, back, at } = await lobbyTab(
      OTHER_PATH,
      OTHER_TABLE,
    );
    await send(LOBBY);
    await go(null);
    await go(null, OTHER_LOBBY);

    await refuse("lobbyFull");
    const stayedAt = at();
    await back();

    expect([stayedAt, location.pathname]).toEqual([
      [LOBBY_PATH, null],
      OTHER_PATH,
    ]);
  });

  it("waits for you to leave your seat", async () => {
    const { store, play, report, wait } = await seatedFromLobby();
    store.set(switchTableAtom, null, { lobby: OTHER_LOBBY });
    await settle();
    const heldAt = location.pathname;

    play({ type: "leave", seat: YOU });
    report(BALANCE_CENTS);
    wait(LANDED_SOON_MS);
    await settle();

    expect([heldAt, location.pathname]).toEqual([
      LOBBY_TABLE_PATH,
      OTHER_LOBBY_PATH,
    ]);
  });
});

/** You've sat down at a lobby's table, which you came to from the lobby. */
async function seatedFromLobby(from = LOBBY_PATH) {
  const table = sharedTable({ seats: [5], you: null });
  history.replaceState({ __TSR_index: 0, key: "first" }, "", from);
  history.pushState({ __TSR_index: 1, key: "second" }, "", LOBBY_TABLE_PATH);
  const tab = await openTab(table);
  table.seatYou(YOU);
  table.report(0);
  table.wait(LANDED_MS);
  return { ...table, ...tab };
}

/** You've sat down at a lobby's table, with another lobby before it, which the server says this of. */
async function backTo(lobbies: ReadonlyArray<OpenLobby>) {
  vi.stubGlobal("fetch", async () => Response.json({ lobbies }));
  const table = await seatedFromLobby(OTHER_LOBBY_PATH);
  await table.press("back");
  return {
    address: location.pathname,
    sent: vi.mocked(table.connection.send).mock.calls,
    reason: table.store.get(rejectionAtom)?.reason,
  };
}

describe("Back to another lobby from your seat", () => {
  const open: OpenLobby = {
    code: OTHER_LOBBY,
    name: null,
    games: ["blackjack", "roulette"],
    people: 4,
    freeSeats: 11,
    isFull: false,
  };

  it.each([
    ["full", [{ ...open, isFull: true }], "lobbyFull"],
    ["gone", [], "lobbyGone"],
  ])("keeps your seat when it's %s", async (_name, lobbies, reason) => {
    expect(await backTo(lobbies)).toEqual({
      address: LOBBY_TABLE_PATH,
      sent: [],
      reason,
    });
  });

  it("leaves your seat when it has room", async () => {
    expect((await backTo([open])).sent).toEqual([[YOU, { type: "leave" }]]);
  });
});

describe("Back to the lobby", () => {
  it("leaves your seat first", async () => {
    const { connection, press, play, report, wait } = await seatedFromLobby();
    await press("back");
    const heldAt = location.pathname;

    play({ type: "leave", seat: YOU });
    report(BALANCE_CENTS);
    wait(LANDED_SOON_MS);
    await settle();

    expect(connection.send).toHaveBeenCalledExactlyOnceWith(YOU, {
      type: "leave",
    });
    expect([heldAt, location.pathname]).toEqual([LOBBY_TABLE_PATH, LOBBY_PATH]);
  });

  it("is held with a bet out", async () => {
    const { press, play, wait } = await seatedFromLobby();
    play(bet(YOU));
    wait(LANDED_MS);

    await press("back");

    expect(location.pathname).toBe(LOBBY_TABLE_PATH);
  });
});
