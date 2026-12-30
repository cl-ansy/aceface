// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand, TableState } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import {
  connectionStatusAtom,
  displayedViewAtom,
  sentMessageAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";

const SEAT = 3;
const SIXTEEN_V_SEVEN: Hand = ["ST", "D7", "H6", "C8"];

let store: Store;

beforeEach(() => {
  store = createStore();
});

afterEach(cleanup);

function sitAt(state: TableState): void {
  const view = viewFor(state, [SEAT]);
  store.set(connectionStatusAtom, "online");
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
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

it("has Clear as an icon that names itself", async () => {
  sitAt(seatedTable([SEAT]));

  await press("Add 25");

  expect(screen.getByRole("button", { name: "Clear" }).textContent).toBe("");
});

it("empties the bet on Clear", async () => {
  sitAt(seatedTable([SEAT]));

  await press("Add 25", "Clear");

  expect(screen.queryByRole("button", { name: "Bet" })).not.toBeNull();
});
