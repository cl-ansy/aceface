// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it } from "vitest";

import {
  fakeLobby,
  lobbyTable,
  lobbyView,
} from "@/connection/testing/fakeLobby";
import { LobbyTables } from "@/lobby/LobbyTables";
import { bindLobby } from "@/state/bindLobby";
import { currentTableAtom } from "@/state/blackjackAtoms";
import { lobbyNoticeAtom, seatTableAtom } from "@/state/lobby";
import { tableSwitchAtom } from "@/state/switching";

import type { LobbyTableView, LobbyView } from "../../apiContract.ts";

const LOBBY = "K7M2QX";
const BLACKJACK = "K7M2QX-blackjack-1";
const ROULETTE = "K7M2QX-roulette-1";

afterEach(() => {
  cleanup();
});

/** The lobby's screen. */
function openLobby({
  seatTable = null,
  ...view
}: Partial<Pick<LobbyView, "people" | "tables">> & {
  seatTable?: string | null;
} = {}) {
  const store = createStore();
  const lobby = fakeLobby();
  bindLobby(store, lobby.connection);
  store.set(currentTableAtom, null);
  store.set(seatTableAtom, seatTable);
  lobby.send(lobbyView(LOBBY, view));
  render(
    <Provider store={store}>
      <LobbyTables />
    </Provider>,
  );
  return { store, ...lobby };
}

function seated(count: number): LobbyTableView["taken"] {
  return Array.from({ length: count }, (_, index) => ({
    seat: index + 1,
    name: `Guest ${4821 + index}`,
    betCents: 0,
  }));
}

/** What the only table's row has for a key, or the text in its place. */
function rowKey(): string | undefined {
  const row = screen.getByRole("listitem");
  return (
    within(row).queryByRole("button")?.getAttribute("aria-label") ??
    within(row).queryByText("Closing")?.textContent ??
    undefined
  );
}

describe("a table's key", () => {
  it.each<[string, Partial<LobbyTableView>, string | null, string]>([
    ["joins one with room", {}, null, "Join Blackjack"],
    ["watches a full one", { taken: seated(7) }, null, "Watch Blackjack"],
    ["is gone from a closing one", { isClosing: true }, null, "Closing"],
    [
      "goes back to yours",
      { taken: seated(7) },
      BLACKJACK,
      "Go back to Blackjack",
    ],
    [
      "goes back to yours as it closes",
      { isClosing: true },
      BLACKJACK,
      "Go back to Blackjack",
    ],
  ])("%s", (_, table, seatTable, label) => {
    openLobby({ tables: [lobbyTable(BLACKJACK, table)], seatTable });

    expect(rowKey()).toBe(label);
  });

  it("goes to its table", async () => {
    const { store } = openLobby();

    await userEvent.click(
      screen.getByRole("button", { name: "Join Roulette" }),
    );

    expect(store.get(tableSwitchAtom)?.table).toBe(ROULETTE);
  });
});

describe("the list", () => {
  it("has a row for each table, however many there are", () => {
    openLobby({
      tables: [
        lobbyTable(BLACKJACK),
        lobbyTable(ROULETTE),
        lobbyTable("K7M2QX-roulette-2"),
      ],
    });

    expect(
      screen.getAllByRole("heading").map((title) => title.textContent),
    ).toEqual(["Blackjack", "Roulette", "Roulette 2"]);
  });

  it("says who's at a table and what they've bet", () => {
    openLobby({
      tables: [
        lobbyTable(BLACKJACK, {
          phase: "playing",
          taken: [
            { seat: 1, name: "Night Owl", betCents: 15_000 },
            { seat: 4, name: "Guest 4821", betCents: 0 },
          ],
        }),
      ],
    });

    expect(screen.getByRole("listitem").textContent).toContain(
      "Night Owl bets 150, Guest 4821",
    );
  });

  it("leaves out what a table's doing when it's too old to know", () => {
    openLobby({
      tables: [lobbyTable(BLACKJACK, { phase: "sideBets" })],
    });

    expect(screen.getByRole("listitem").textContent).not.toContain("sideBets");
  });
});

describe("the people here", () => {
  it("are counted and named", () => {
    openLobby({ people: ["Night Owl", "Guest 4821"] });

    expect(screen.getByText("2 people here").parentElement?.textContent).toBe(
      "2 people here Night Owl, Guest 4821",
    );
  });
});

describe("the way back to your seat", () => {
  it("leads to a table that isn't in this lobby", async () => {
    const { store } = openLobby({ seatTable: "main" });

    await userEvent.click(screen.getByRole("button", { name: "Go back" }));

    expect(store.get(tableSwitchAtom)?.table).toBe("main");
  });

  it("isn't there with no money at a table", () => {
    openLobby();

    expect(screen.queryByRole("button", { name: /^Go back/ })).toBeNull();
  });
});

it("says why you landed in this lobby", () => {
  const { store } = openLobby();

  store.set(lobbyNoticeAtom, "otherLobby");
  cleanup();
  render(
    <Provider store={store}>
      <LobbyTables />
    </Provider>,
  );

  expect(screen.getByRole("status").textContent).toContain(
    "That lobby was full or has closed",
  );
});

describe("a lobby that's turned you away", () => {
  it("offers to play as a guest once your session has ended", () => {
    const { store, status } = openLobby();
    status("signedOut");
    cleanup();

    render(
      <Provider store={store}>
        <LobbyTables />
      </Provider>,
    );

    expect([
      screen.queryByRole("button", { name: "Play as a guest" }) !== null,
      screen.queryByRole("list"),
    ]).toEqual([true, null]);
  });
});
