// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it } from "vitest";

import { BlackjackMenu } from "@/scene/blackjack/panels/BlackjackMenu";
import TableMenu from "@/scene/common/panels/TableMenu";
import { accountAtom } from "@/state/accountAtoms";
import { lobbyView } from "@/connection/testing/fakeLobby";
import { lobbyViewAtom } from "@/state/lobby";
import { currentTableAtom, stoppedStatusAtom } from "@/state/table";

afterEach(cleanup);

const ACCOUNT = {
  id: "player-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

function openMenu(store: Store, hasRules?: boolean): void {
  render(
    <Provider store={store}>
      <TableMenu hasRules={hasRules} />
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
  openMenu(store, table !== null);
  return screen.getAllByRole("menuitem").map((row) => row.textContent);
}

it("names its button Menu before the table's first view", () => {
  const markup = renderToStaticMarkup(
    <Provider store={createStore()}>
      <TableMenu hasRules />
    </Provider>,
  );

  expect(markup).toMatch(/<button[^>]*aria-label="Menu"/);
});

it("has the lobby's link at its tables", () => {
  expect(rowsAt("K7M2QX-blackjack-1")).toEqual([
    "Rules",
    "Invite",
    "Account",
    "Settings",
  ]);
});

it("has basic strategy first at blackjack", () => {
  const store = createStore();
  store.set(currentTableAtom, "K7M2QX-blackjack-1");
  store.set(lobbyViewAtom, lobbyView("K7M2QX"));
  store.set(accountAtom, ACCOUNT);
  render(
    <Provider store={store}>
      <BlackjackMenu />
    </Provider>,
  );

  fireEvent.keyDown(screen.getByRole("button", { name: "Menu" }), {
    key: "Enter",
  });

  expect(screen.getAllByRole("menuitem").map((row) => row.textContent)).toEqual(
    ["Basic strategy", "Rules", "Invite", "Account", "Settings"],
  );
});

it("has only your account in the lobby", () => {
  expect(rowsAt(null)).toEqual(["Account"]);
});

it.each([
  ["a table on its way out", "main", false],
  ["a table with a code, whose link lets nobody new in", "ABC234", false],
  ["a missing table, whose link would be dead", "K7M2QX-roulette-9", true],
])("leaves out Invite at %s", (_, table, isMissing) => {
  expect(rowsAt(table, { isMissing })).not.toContain("Invite");
});

it("isn't there in the lobby without an account, with no rows to show", () => {
  render(
    <Provider store={createStore()}>
      <TableMenu />
    </Provider>,
  );

  expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
});

it("has only the game's own rows without an account", () => {
  expect(rowsAt("K7M2QX-blackjack-1", { hasAccount: false })).toEqual([
    "Rules",
    "Settings",
  ]);
});

it("opens the settings from its row", async () => {
  openMenu(createStore(), true);

  fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));

  expect(await screen.findByRole("dialog", { name: "Settings" })).toBeDefined();
});
