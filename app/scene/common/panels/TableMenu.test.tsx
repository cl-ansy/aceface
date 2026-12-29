// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import TableMenu from "@/scene/common/panels/TableMenu";
import { accountAtom } from "@/state/accountAtoms";
import { lobbyView } from "@/connection/testing/fakeLobby";
import { lobbyViewAtom } from "@/state/lobby";
import { currentTableAtom, stoppedStatusAtom } from "@/state/table";
import { sharedRoulette } from "@/state/testing/rouletteTable";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const ACCOUNT = {
  id: "player-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

function openMenu(store: Store, rulesLabel?: string): void {
  render(
    <Provider store={store}>
      <TableMenu rulesLabel={rulesLabel} />
    </Provider>,
  );
  fireEvent.keyDown(screen.getByRole("button", { name: "Menu" }), {
    key: "Enter",
  });
}

/** What the menu has, in order, on the page of a table or of the lobby. */
function rowsAt(
  table: string | null,
  { hasAccount = true, isMissing = false } = {},
): ReadonlyArray<string | null> {
  const store = createStore();
  store.set(currentTableAtom, table);
  store.set(lobbyViewAtom, lobbyView("K7M2QX"));
  store.set(accountAtom, hasAccount ? ACCOUNT : null);
  store.set(stoppedStatusAtom, isMissing ? "tableMissing" : null);
  openMenu(store, table === null ? undefined : "Rules");
  return screen.getAllByRole("menuitem").map((row) => row.textContent);
}

it("names its button Menu before the table's first view", () => {
  const markup = renderToStaticMarkup(
    <Provider store={createStore()}>
      <TableMenu rulesLabel="Rules and stats" />
    </Provider>,
  );

  expect(markup).toMatch(/<button[^>]*aria-label="Menu"/);
});

it("says why the lobby is off while a ball rolls", async () => {
  vi.useFakeTimers();
  const { store, otherBets, lock } = sharedRoulette();
  store.set(currentTableAtom, "roulette");
  store.set(accountAtom, ACCOUNT);
  await otherBets();
  await lock();

  openMenu(store, "Rules");

  expect(screen.getByRole("menuitem", { name: /^Lobby/ }).textContent).toBe(
    "LobbyWait for the ball to land.",
  );
});

it("has the lobby, its link and other lobbies at a lobby's table", () => {
  expect(rowsAt("K7M2QX-blackjack-1").slice(0, 5)).toEqual([
    "Rules",
    "Lobby",
    "Invite",
    "Find a lobby",
    "New lobby",
  ]);
});

it("has no rules in the lobby, nor a way to where you are", () => {
  expect(rowsAt(null).slice(0, 3)).toEqual([
    "Invite",
    "Find a lobby",
    "New lobby",
  ]);
});

it.each([
  ["a table on its way out", "main", false],
  ["a table with a code, whose link lets nobody new in", "ABC234", false],
  ["a missing table, whose link would be dead", "K7M2QX-roulette-9", true],
])("leaves out Invite at %s", (_, table, isMissing) => {
  expect(rowsAt(table, { isMissing })).not.toContain("Invite");
});

it("has no other tables without an account", () => {
  expect(rowsAt("main", { hasAccount: false })).not.toContain("Lobby");
});
