// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import TableMenu from "@/scene/common/panels/TableMenu";
import { accountAtom } from "@/state/accountAtoms";
import { currentTableAtom } from "@/state/table";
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

it("names its button Menu before the table's first view", () => {
  const markup = renderToStaticMarkup(
    <Provider store={createStore()}>
      <TableMenu rulesLabel="Rules and stats" />
    </Provider>,
  );

  expect(markup).toMatch(/<button[^>]*aria-label="Menu"/);
});

it.each([
  ["main", ["Roulette table"]],
  ["roulette", ["Blackjack table"]],
  ["RABC234", ["Blackjack table", "Roulette table"]],
])("leads to the tables you're not at from %s", async (table, rows) => {
  const store = createStore();
  store.set(currentTableAtom, table);
  store.set(accountAtom, ACCOUNT);
  render(
    <Provider store={store}>
      <TableMenu rulesLabel="Rules" />
    </Provider>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Menu" }));

  const labels = screen
    .getAllByRole("menuitem")
    .map((item) => item.textContent)
    .filter((label) => /^(Blackjack|Roulette) table$/.test(label));
  expect(labels).toEqual(rows);
});

it("says why the other tables are off while a ball rolls", async () => {
  vi.useFakeTimers();
  const { store, otherBets, lock } = sharedRoulette();
  store.set(currentTableAtom, "roulette");
  store.set(accountAtom, ACCOUNT);
  await otherBets();
  await lock();
  render(
    <Provider store={store}>
      <TableMenu rulesLabel="Rules" />
    </Provider>,
  );

  fireEvent.keyDown(screen.getByRole("button", { name: "Menu" }), {
    key: "Enter",
  });

  expect(
    screen.getByRole("menuitem", { name: /^Blackjack table/ }).textContent,
  ).toBe("Blackjack tableWait for the ball to land.");
});
