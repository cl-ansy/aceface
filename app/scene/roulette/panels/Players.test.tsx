// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import { RouletteCorner } from "@/scene/roulette/hud/RouletteCorner";
import { PlayersDialog, PlayersPanel } from "@/scene/roulette/panels/Players";
import { seatNamesAtom } from "@/state/table";
import { sitAtRoulette } from "@/state/testing/rouletteTable";

afterEach(cleanup);

function atTable() {
  const store = createStore();
  sitAtRoulette(store);
  store.set(
    seatNamesAtom,
    new Map([
      [4, "grace"],
      [1, "ada"],
    ]),
  );
  return store;
}

const listed = () =>
  screen.getAllByRole("listitem").map(({ textContent }) => textContent);

it("lists who's seated in seat order, with you as You", () => {
  render(
    <Provider store={atTable()}>
      <PlayersPanel />
    </Provider>,
  );

  expect(listed()).toEqual(["You", "grace"]);
});

it("shows nothing at a table that names nobody", () => {
  const { container } = render(
    <Provider store={createStore()}>
      <PlayersPanel />
    </Provider>,
  );

  expect(container.innerHTML).toBe("");
});

it("opens the list from the menu", async () => {
  const user = userEvent.setup();
  render(
    <Provider store={atTable()}>
      <RouletteCorner />
      <PlayersDialog />
    </Provider>,
  );
  await user.click(screen.getByRole("button", { name: "Menu" }));

  await user.click(screen.getByRole("menuitem", { name: "Players" }));

  await screen.findByRole("dialog", { name: "Players" });
  expect(listed()).toEqual(["You", "grace"]);
});
