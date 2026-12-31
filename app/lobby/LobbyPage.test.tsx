// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import { LobbyPage } from "@/lobby/LobbyPage";
import { followAccountAtom } from "@/state/accountAtoms";
import { currentTableAtom } from "@/state/table";

const USER = {
  id: "player-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};
const BALANCE_CENTS = 123_400;

afterEach(cleanup);

function openLobby(tableId: string | null): void {
  const store = createStore();
  store.set(currentTableAtom, null);
  store.set(followAccountAtom, {
    user: USER,
    tableId,
    balanceCents: BALANCE_CENTS,
  });
  render(
    <Provider store={store}>
      <LobbyPage />
    </Provider>,
  );
}

it("shows your balance", () => {
  openLobby(null);

  expect(screen.getByText("Balance").parentElement?.textContent).toBe(
    "Balance1,234credits",
  );
});

it("shows no balance while a table has your money", () => {
  openLobby("K7M2QX-blackjack-1");

  expect(screen.queryByText("Balance")).toBeNull();
});
