import { createStore } from "jotai";
import { describe, expect, it, vi } from "vitest";

import { fakeLobby, lobbyView } from "@/connection/testing/fakeLobby";
import { bindLobby } from "@/state/bindLobby";
import {
  connectionStatusAtom,
  currentTableAtom,
  LINK_NOTICE_DELAY_MS,
  tableSwitchAtom,
} from "@/state/blackjackAtoms";
import {
  enterLobbyAtom,
  lobbyStoppedAtom,
  lobbyViewAtom,
  placeLinkNoticeAtom,
  placeStatusAtom,
  reconnectAtom,
  seatTableAtom,
} from "@/state/lobby";
import { leaveSeatAtom } from "@/state/play";
import { leaveAtom } from "@/state/rouletteBets";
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

const LOBBY = "K7M2QX";
const OTHER_LOBBY = "ABC234";
const TABLE = "K7M2QX-blackjack-1";

fakeClock();

/** A page in the lobby, with no table open. */
function inLobby() {
  const store = createStore();
  const lobby = fakeLobby();
  bindLobby(store, lobby.connection);
  store.set(currentTableAtom, null);
  lobby.send(lobbyView(LOBBY));
  lobby.status("online");
  return { store, ...lobby };
}

describe("the lobby you're in", () => {
  it("stays on show while the link is down", () => {
    const { store, status } = inLobby();

    status("reconnecting");

    expect(store.get(lobbyViewAtom)?.code).toBe(LOBBY);
  });

  it("stays on show while you ask for another", () => {
    const { store, connection } = inLobby();

    store.set(enterLobbyAtom, OTHER_LOBBY);

    expect(store.get(lobbyViewAtom)?.code).toBe(LOBBY);
    expect(connection.enter).toHaveBeenLastCalledWith(OTHER_LOBBY);
  });

  it("goes once it won't have you back", () => {
    const { store, status } = inLobby();

    status("lobbyFull");

    expect(store.get(lobbyViewAtom)).toBeNull();
  });

  it("stays when any will do", () => {
    const { store } = inLobby();

    store.set(enterLobbyAtom, null);

    expect(store.get(lobbyViewAtom)?.code).toBe(LOBBY);
  });
});

describe("the lobby's link", () => {
  it("is said to be down once it has been for a while", () => {
    const { store, status } = inLobby();
    status("reconnecting");
    const before = store.get(placeLinkNoticeAtom);

    vi.advanceTimersByTime(LINK_NOTICE_DELAY_MS);

    expect([before, store.get(placeLinkNoticeAtom)]).toEqual([
      null,
      "reconnecting",
    ]);
  });

  it("holds why it stopped while it tries again", () => {
    const { store, status } = inLobby();
    status("openedElsewhere");

    status("connecting");

    expect(store.get(lobbyStoppedAtom)).toBe("openedElsewhere");
  });

  it("drops why a lobby turned you away once you ask for one", () => {
    const { store, status } = inLobby();
    status("lobbyGone");

    store.set(enterLobbyAtom, null);

    expect(store.get(lobbyStoppedAtom)).toBeNull();
  });

  it("isn't what a table's screen goes by", () => {
    const { store, status } = inLobby();
    store.set(currentTableAtom, TABLE);
    store.set(connectionStatusAtom, "online");

    status("reconnecting");

    expect(store.get(placeStatusAtom)).toBe("online");
  });

  it("is tried again with the table's", () => {
    const table = sharedTable({ seats: [5], you: null });
    const { connection } = fakeLobby();
    bindLobby(table.store, connection);

    table.store.set(reconnectAtom);

    expect(connection.reconnect).toHaveBeenCalledOnce();
    expect(table.connection.reconnect).toHaveBeenCalledOnce();
  });
});

describe("the table with your money", () => {
  it("follows what a table reports", () => {
    const table = sharedTable({ seats: [5], you: null });
    table.report(0, { tableId: TABLE });
    const seated = table.store.get(seatTableAtom);

    table.report(BALANCE_CENTS);

    expect([seated, table.store.get(seatTableAtom)]).toEqual([TABLE, null]);
  });

  it.each(["tableFull", "tableMissing"] as const)(
    "is forgotten when it says %s",
    (status) => {
      const table = sharedTable({ seats: [5], you: null });
      table.store.set(currentTableAtom, TABLE);
      table.store.set(seatTableAtom, TABLE);

      table.status(status);

      expect(table.store.get(seatTableAtom)).toBeNull();
    },
  );

  it("is kept when another table is full", () => {
    const table = sharedTable({ seats: [5], you: null });
    table.store.set(currentTableAtom, "main");
    table.store.set(seatTableAtom, TABLE);

    table.status("tableFull");

    expect(table.store.get(seatTableAtom)).toBe(TABLE);
  });

  it("outlives the table that reported it", () => {
    const table = sharedTable({ seats: [5], you: null });
    table.report(0, { tableId: TABLE });

    table.unbind();

    expect(table.store.get(seatTableAtom)).toBe(TABLE);
  });
});

describe("Leave", () => {
  it("goes to the lobby once your money is back", () => {
    const table = sharedTable({ seats: [YOU, 5] });
    bindLobby(table.store, fakeLobby().connection);

    table.store.set(leaveSeatAtom);
    table.play({ type: "leave", seat: YOU });
    table.report(BALANCE_CENTS);
    table.wait(LANDED_SOON_MS);

    expect(table.store.get(tableSwitchAtom)).toMatchObject({
      table: null,
      status: "going",
    });
  });

  it("only leaves your seat where there's no lobby", () => {
    const table = sharedTable({ seats: [YOU, 5] });

    table.store.set(leaveSeatAtom);

    expect(table.connection.send).toHaveBeenCalledWith(YOU, { type: "leave" });
    expect(table.store.get(tableSwitchAtom)).toBeNull();
  });

  it("only leaves your seat with a bet out", () => {
    const table = sharedTable({ seats: [YOU, 5] });
    bindLobby(table.store, fakeLobby().connection);
    table.play(bet(YOU));
    table.wait(LANDED_MS);

    table.store.set(leaveSeatAtom);

    expect(table.connection.send).toHaveBeenCalledWith(YOU, { type: "leave" });
    expect(table.store.get(tableSwitchAtom)).toBeNull();
  });

  it("goes to the lobby from roulette", async () => {
    const table = sharedRoulette();
    table.answerAtOnce();
    bindLobby(table.store, fakeLobby().connection);

    table.store.set(leaveAtom);
    await table.shown();
    table.report({ tableId: null });
    await table.shown();

    expect(table.store.get(tableSwitchAtom)).toMatchObject({
      table: null,
      status: "going",
    });
  });
});
