import { createStore } from "jotai";
import { describe, expect, it } from "vitest";

import {
  fakeLobby,
  lobbyTable,
  lobbyView,
} from "@/connection/testing/fakeLobby";
import { bindLobby } from "@/state/bindLobby";
import {
  hoveredTableAtom,
  landingAtom,
  listChoiceAtom,
  litTablesAtom,
  pointedTableAtom,
  toggleListAtom,
  warmTableAtom,
} from "@/state/lobbyScene";
import { currentTableAtom } from "@/state/table";
import { leaveTableAtom } from "@/state/tableAtoms";

const ROULETTE = "K7M2QX-roulette-1";

/** You've picked roulette from the lobby. */
function picked() {
  const store = createStore();
  bindLobby(store, fakeLobby().connection);
  store.set(currentTableAtom, ROULETTE);
  return store;
}

describe("the table that's pointed at", () => {
  it("is the one you've picked while it loads", () => {
    expect(picked().get(pointedTableAtom)).toBe(ROULETTE);
  });

  it("is none once that one is drawn in full", () => {
    const store = picked();

    store.set(landingAtom, { table: ROULETTE, hasGlided: true });
    store.set(warmTableAtom, ROULETTE);

    expect(store.get(pointedTableAtom)).toBeNull();
  });

  it("is forgotten as the list opens over its label", () => {
    const store = createStore();
    store.set(currentTableAtom, null);
    store.set(hoveredTableAtom, ROULETTE);

    store.set(toggleListAtom);

    expect(store.get(pointedTableAtom)).toBeNull();
  });

  it("is forgotten as you leave, since what it was over has gone", () => {
    const store = createStore();
    store.set(currentTableAtom, null);
    store.set(hoveredTableAtom, ROULETTE);

    store.set(leaveTableAtom);

    expect(store.get(pointedTableAtom)).toBeNull();
  });
});

it("puts the list back as it starts once you go to a table", () => {
  const store = createStore();
  store.set(listChoiceAtom, true);

  store.set(leaveTableAtom);

  expect(store.get(listChoiceAtom)).toBeNull();
});

describe("the tables the lamps hang over", () => {
  const LOBBY = "K7M2QX";

  function openLobby() {
    const store = createStore();
    const lobby = fakeLobby();
    bindLobby(store, lobby.connection);
    lobby.send(lobbyView(LOBBY));
    return { store, lobby, before: store.get(litTablesAtom) };
  }

  it("are the same array when the lobby sends the same tables again", () => {
    const { store, lobby, before } = openLobby();

    lobby.send(lobbyView(LOBBY));

    expect(store.get(litTablesAtom)).toBe(before);
  });

  it("have one more once a table is added", () => {
    const { store, lobby } = openLobby();

    lobby.send(
      lobbyView(LOBBY, {
        tables: [
          lobbyTable(`${LOBBY}-blackjack-1`),
          lobbyTable(`${LOBBY}-roulette-1`),
          lobbyTable(`${LOBBY}-roulette-2`),
        ],
      }),
    );

    expect(store.get(litTablesAtom)).toHaveLength(3);
  });
});
