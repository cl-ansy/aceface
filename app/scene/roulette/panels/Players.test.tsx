// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, expect, it } from "vitest";

import type { SeatNames } from "@/connection/TableConnection";
import { RouletteMenu } from "@/scene/roulette/hud/RouletteMenu";
import { PlayersDialog, PlayersPanel } from "@/scene/roulette/panels/Players";
import { seatNamesAtom } from "@/state/table";
import { sitAtRoulette } from "@/state/testing/rouletteTable";

afterEach(cleanup);

const NAMES: SeatNames = new Map([
  [4, { name: "grace" }],
  [1, { name: "ada" }],
]);

function atTable(names = NAMES) {
  const store = createStore();
  sitAtRoulette(store);
  store.set(seatNamesAtom, names);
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

it("says how many spins each player with a count has played", () => {
  const names: SeatNames = new Map([
    [1, { name: "ada", rounds: 2140 }],
    [2, { name: "grace", rounds: 1 }],
    [4, { name: "Guest 4821" }],
  ]);
  render(
    <Provider store={atTable(names)}>
      <PlayersPanel />
    </Provider>,
  );

  expect(listed()).toEqual(["You2,140 spins", "grace1 spin", "Guest 4821"]);
});

it("heads the counts once someone has one", () => {
  const names: SeatNames = new Map([[4, { name: "grace", rounds: 48 }]]);
  render(
    <Provider store={atTable(names)}>
      <PlayersPanel />
    </Provider>,
  );

  expect(screen.queryByText("Spins")).not.toBeNull();
});

it("has no heading while nobody has a count", () => {
  render(
    <Provider store={atTable()}>
      <PlayersPanel />
    </Provider>,
  );

  expect(screen.queryByText("Spins")).toBeNull();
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
      <RouletteMenu />
      <PlayersDialog />
    </Provider>,
  );
  await user.click(screen.getByRole("button", { name: "Menu" }));

  await user.click(screen.getByRole("menuitem", { name: "Players" }));

  await screen.findByRole("dialog", { name: "Players" });
  expect(listed()).toEqual(["You", "grace"]);
});
