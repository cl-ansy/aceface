import { createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fakeLobby,
  lobbyTable,
  lobbyView,
} from "@/connection/testing/fakeLobby";
import { fakeWindow } from "@/connection/testing/fakeWindow";
import { isFocusOwedAtom } from "@/lib/useArrivalFocus";
import {
  createPlaceOpener,
  openTableAtom,
  placeAtom,
} from "@/navigation/openTable";
import type { GameStart } from "@/navigation/openTable";
import { bindLobby } from "@/state/bindLobby";
import { currentTableAtom } from "@/state/blackjackAtoms";
import { lobbyNoticeAtom, seatTableAtom } from "@/state/lobby";
import { tableDialogAtom } from "@/state/tableAtoms";

const BLACKJACK_CODE = "ABC234";
const LOBBY = "K7M2QX";
const OTHER_LOBBY = "XYZ789";
const TABLE = "K7M2QX-blackjack-1";

function Page() {
  return null;
}

/** A page with no lobby, whose chunks load at once unless the test says how, with what each table did, oldest first. */
function opener({
  roulette,
  isNewVersionOut = false,
}: {
  roulette?: () => Promise<GameStart>;
  isNewVersionOut?: boolean;
} = {}) {
  const store = createStore();
  const log: Array<string> = [];
  const loaded: GameStart = {
    Page,
    start: (_store, _win, table) => {
      log.push(`open ${table}`);
      return () => log.push(`leave ${table}`);
    },
  };
  const open = createPlaceOpener({
    store,
    win: fakeWindow("https://gambaly.com").win,
    access: { session: { signIn: vi.fn() }, lookUp: vi.fn() },
    starts: {
      blackjack: async () => loaded,
      roulette: roulette ?? (async () => loaded),
    },
    isNewVersionOut: () => isNewVersionOut,
    reload: () => log.push("reload"),
  });
  return {
    store,
    log,
    loaded,
    open,
    openTable: (table: string) => open({ lobby: null, table }),
  };
}

/** The same with a lobby, which has said nothing yet. */
function openerWithLobby(options?: Parameters<typeof opener>[0]) {
  const page = opener(options);
  const lobby = fakeLobby();
  bindLobby(page.store, lobby.connection);
  return {
    ...page,
    ...lobby,
    /** The table that's open, null for the lobby, and why you're there. */
    shown: () => [
      page.store.get(openTableAtom)?.table,
      page.store.get(lobbyNoticeAtom),
    ],
  };
}

function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the keyboard's focus", () => {
  it("stays put on the page's first table, though the lobby came before it", () => {
    const { store, open, send } = openerWithLobby();

    open({ lobby: LOBBY, table: TABLE });
    send(lobbyView(LOBBY));

    expect(store.get(isFocusOwedAtom)).toBe(false);
  });

  it("is for the bar of a table you go to", () => {
    const { store, open, send } = openerWithLobby();
    open({ lobby: null, table: null });
    send(lobbyView(LOBBY));

    open({ lobby: LOBBY, table: TABLE });

    expect(store.get(isFocusOwedAtom)).toBe(true);
  });
});

describe("opening a table", () => {
  it("leaves the last one before it opens the next", async () => {
    const { log, openTable } = opener();
    openTable("main");
    await settle();

    openTable("roulette");
    await settle();

    expect(log).toEqual(["open main", "leave main", "open roulette"]);
  });

  it("opens the same one once", async () => {
    const { log, openTable } = opener();
    openTable("main");
    await settle();

    openTable("main");
    await settle();

    expect(log).toEqual(["open main"]);
  });

  it("goes between two tables of one game", async () => {
    const { log, openTable } = opener();
    openTable("main");
    await settle();

    openTable(BLACKJACK_CODE);
    await settle();

    expect(log).toEqual(["open main", "leave main", "open ABC234"]);
  });

  it("says which table the page is at", () => {
    const { store, openTable } = opener();

    openTable("roulette");

    expect([
      store.get(currentTableAtom),
      store.get(openTableAtom)?.table,
    ]).toEqual(["roulette", "roulette"]);
  });

  it("never opens one that's left while its chunk loads", async () => {
    const chunk = Promise.withResolvers<GameStart>();
    const { log, loaded, openTable } = opener({
      roulette: () => chunk.promise,
    });
    openTable("roulette");
    openTable("main");

    chunk.resolve(loaded);
    await settle();

    expect(log).toEqual(["open main"]);
  });

  it("opens one once that's gone back to while its chunk loads", async () => {
    const chunk = Promise.withResolvers<GameStart>();
    const { log, loaded, openTable } = opener({
      roulette: () => chunk.promise,
    });
    openTable("roulette");
    openTable("main");
    openTable("roulette");

    chunk.resolve(loaded);
    await settle();

    expect(log).toEqual(["open roulette"]);
  });

  it("opens the next one after a chunk that didn't load", async () => {
    const { log, openTable } = opener({
      roulette: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    openTable("roulette");
    await settle();

    openTable("main");
    await settle();

    expect(log).toEqual(["open main"]);
  });
});

describe("opening a table once a new version is out", () => {
  it("loads the page again for the next one", async () => {
    const { log, openTable } = opener({ isNewVersionOut: true });
    openTable("main");
    await settle();

    openTable("roulette");
    await settle();

    expect(log).toEqual(["open main", "reload"]);
  });

  it("doesn't for the one that's open", async () => {
    const { log, openTable } = opener({ isNewVersionOut: true });
    openTable("main");
    await settle();

    openTable("main");
    await settle();

    expect(log).toEqual(["open main"]);
  });

  it("loads the page again for another lobby", () => {
    const { log, open, send } = openerWithLobby({ isNewVersionOut: true });
    open({ lobby: LOBBY, table: null });
    send(lobbyView(LOBBY));

    open({ lobby: OTHER_LOBBY, table: null });

    expect(log).toEqual(["reload"]);
  });

  it("doesn't as the address takes the lobby you're put in", () => {
    const { store, log, open, send } = openerWithLobby({
      isNewVersionOut: true,
    });
    open({ lobby: null, table: null });
    send(lobbyView(LOBBY));

    open(store.get(placeAtom) ?? { lobby: null, table: null });

    expect(log).toEqual([]);
  });
});

describe("a page with no lobby", () => {
  it("opens main at the root", async () => {
    const { log, open } = opener();

    open({ lobby: null, table: null });
    await settle();

    expect(log).toEqual(["open main"]);
  });
});

describe("opening the lobby", () => {
  it("takes the address of the one you're put in", () => {
    const { store, open, send, shown } = openerWithLobby();
    open({ lobby: null, table: null });

    send(lobbyView(LOBBY));

    expect(store.get(placeAtom)).toEqual({ lobby: LOBBY, table: null });
    expect(shown()).toEqual([null, null]);
  });

  it("stays at the address of one that turns you away", () => {
    const { store, open, status, shown } = openerWithLobby();
    open({ lobby: LOBBY, table: TABLE });

    status("lobbyFull");

    expect(store.get(placeAtom)).toEqual({ lobby: LOBBY, table: TABLE });
    expect(shown()).toEqual([null, null]);
  });

  it("leaves the table that was open", async () => {
    const { store, log, open, openTable } = openerWithLobby();
    store.set(seatTableAtom, BLACKJACK_CODE);
    openTable(BLACKJACK_CODE);
    await settle();

    open({ lobby: LOBBY, table: null });

    expect(log).toEqual(["open ABC234", "leave ABC234"]);
  });

  it("stops saying why you're still here once you go somewhere", () => {
    const { open, refuse, shown } = inLobbyWithSheet();
    open({ lobby: OTHER_LOBBY, table: null });
    refuse("lobbyFull");

    open({ lobby: LOBBY, table: TABLE });

    expect(shown()).toEqual([TABLE, null]);
  });
});

/** You're in a lobby with Invite open, since Other lobbies would ask the server for its list. */
function inLobbyWithSheet() {
  const page = openerWithLobby();
  page.open({ lobby: LOBBY, table: null });
  page.send(lobbyView(LOBBY));
  page.store.set(tableDialogAtom, "invite");
  return page;
}

describe("going from one lobby to another", () => {
  it("closes the sheet", () => {
    const { store, open } = inLobbyWithSheet();

    open({ lobby: OTHER_LOBBY, table: null });

    expect(store.get(tableDialogAtom)).toBeNull();
  });

  it("waits for the other one while the one you're in still speaks", () => {
    const { store, open, send, shown } = inLobbyWithSheet();
    const place = { lobby: OTHER_LOBBY, table: `${OTHER_LOBBY}-blackjack-1` };
    open(place);

    send(lobbyView(LOBBY, { people: ["Night Owl"] }));

    expect([store.get(placeAtom), shown()]).toEqual([place, [null, null]]);
  });

  it.each(["lobbyFull", "lobbyGone"] as const)(
    "stays where you are when the other one is %s",
    (refusal) => {
      const { store, open, refuse, shown } = inLobbyWithSheet();
      open({ lobby: OTHER_LOBBY, table: `${OTHER_LOBBY}-blackjack-1` });

      refuse(refusal);

      expect([store.get(placeAtom), shown()]).toEqual([
        { lobby: LOBBY, table: null },
        [null, refusal],
      ]);
    },
  );

  it("keeps the way back to your seat when the other one turns you away", () => {
    const { store, open, refuse } = inLobbyWithSheet();
    store.set(seatTableAtom, TABLE);
    open({ lobby: OTHER_LOBBY, table: `${OTHER_LOBBY}-blackjack-1` });

    refuse("lobbyFull");

    expect(store.get(seatTableAtom)).toBe(TABLE);
  });
});

describe("opening a lobby's table", () => {
  it("waits for the lobby to list it", async () => {
    const { log, open, send } = openerWithLobby();
    open({ lobby: LOBBY, table: TABLE });
    await settle();
    const before = [...log];

    send(lobbyView(LOBBY));
    await settle();

    expect([before, log]).toEqual([[], [`open ${TABLE}`]]);
  });

  it("stays open when the lobby won't have you back", async () => {
    const { log, open, send, status } = openerWithLobby();
    open({ lobby: LOBBY, table: TABLE });
    send(lobbyView(LOBBY));
    await settle();

    status("lobbyFull");
    await settle();

    expect(log).toEqual([`open ${TABLE}`]);
  });

  it("lands in the lobby when it has no such table", () => {
    const { open, send, shown } = openerWithLobby();
    open({ lobby: LOBBY, table: `${LOBBY}-roulette-9` });

    send(lobbyView(LOBBY));

    expect(shown()).toEqual([null, "noTable"]);
  });

  it("opens a closing one only with money there", () => {
    const closing = lobbyView(LOBBY, {
      tables: [lobbyTable(TABLE, { isClosing: true })],
    });
    const stranger = openerWithLobby();
    stranger.open({ lobby: LOBBY, table: TABLE });
    const player = openerWithLobby();
    player.store.set(seatTableAtom, TABLE);
    player.open({ lobby: LOBBY, table: TABLE });

    stranger.send(closing);
    player.send(closing);

    expect([stranger.shown(), player.shown()]).toEqual([
      [null, "noTable"],
      [TABLE, null],
    ]);
  });

  it("doesn't lead back to a seat at a table that's gone", () => {
    const { store, open, send } = openerWithLobby();
    store.set(seatTableAtom, TABLE);
    open({ lobby: LOBBY, table: TABLE });

    send(lobbyView(LOBBY, { tables: [] }));

    expect(store.get(seatTableAtom)).toBeNull();
  });
});

describe("opening a table that was there before lobbies", () => {
  it.each(["main", "roulette", BLACKJACK_CODE])(
    "opens the lobby in place of %s without money there, and says so",
    (table) => {
      const { openTable, send, shown } = openerWithLobby();
      openTable(table);

      send(lobbyView(LOBBY));

      expect(shown()).toEqual([null, "noTable"]);
    },
  );

  it.each(["main", BLACKJACK_CODE])("opens %s with money there", (table) => {
    const { store, openTable, send, shown } = openerWithLobby();
    openTable(table);

    store.set(seatTableAtom, table);
    send(lobbyView(LOBBY));

    expect(shown()).toEqual([table, null]);
  });

  it("stays once you've left your seat", () => {
    const { store, openTable, send, shown } = openerWithLobby();
    store.set(seatTableAtom, "main");
    openTable("main");
    send(lobbyView(LOBBY));

    store.set(seatTableAtom, null);

    expect(shown()).toEqual(["main", null]);
  });
});
