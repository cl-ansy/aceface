// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber, TableState } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import { accountAtom } from "@/state/accountAtoms";
import {
  connectionStatusAtom,
  displayedViewAtom,
  sentMessageAtom,
  stoppedStatusAtom,
  tableSwitchAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import { tableDialogAtom } from "@/state/tableAtoms";

const SEAT = 3;
const SIXTEEN_V_SEVEN: Hand = ["ST", "D7", "H6", "C8"];

let store: Store;

beforeEach(() => {
  store = createStore();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const GUEST = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

function showTable(
  state: TableState,
  yourSeats: ReadonlyArray<SeatNumber>,
): void {
  const view = viewFor(state, yourSeats);
  store.set(connectionStatusAtom, "online");
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
}

function sitAt(state: TableState): void {
  showTable(state, [SEAT]);
}

/** Presses these in the bar, one after the other. */
async function press(...names: ReadonlyArray<string>): Promise<void> {
  render(
    <Provider store={store}>
      <BottomBar />
    </Provider>,
  );
  const user = userEvent.setup();
  for (const name of names) {
    await user.click(screen.getByRole("button", { name }));
  }
}

function turnedAwayFromFullTable(): void {
  store.set(accountAtom, GUEST);
  store.set(stoppedStatusAtom, "tableFull");
  store.set(connectionStatusAtom, "tableFull");
}

it("goes to the lobby from a full table", async () => {
  turnedAwayFromFullTable();

  await press("Lobby");

  expect(store.get(tableSwitchAtom)?.table).toBeNull();
});

it("goes back to the lobby while a seat is open", async () => {
  store.set(accountAtom, GUEST);
  showTable(seatedTable([]), []);

  await press("Back to lobby");

  expect(store.get(tableSwitchAtom)?.table).toBeNull();
});

it("opens Find a lobby from a full table", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ lobbies: [] }));
  turnedAwayFromFullTable();

  await press("Find a lobby");

  expect(store.get(tableDialogAtom)).toBe("lobbies");
});

it("sends a surrender", async () => {
  const table = seatedTable([SEAT], { shoeTop: SIXTEEN_V_SEVEN });
  sitAt(applied(table, { type: "bet", seat: SEAT, amountCents: 1000 }).state);

  await press("Surrender");

  expect(store.get(sentMessageAtom)).toEqual({
    kind: "act",
    seat: SEAT,
    action: { type: "surrender" },
  });
});

it("empties the bet on Clear", async () => {
  sitAt(seatedTable([SEAT]));

  await press("Add 25", "Clear");

  expect(screen.queryByRole("button", { name: "Bet" })).not.toBeNull();
});
