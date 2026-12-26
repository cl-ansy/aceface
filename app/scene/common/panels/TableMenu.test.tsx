// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it } from "vitest";

import TableMenu from "@/scene/common/panels/TableMenu";
import { accountAtom } from "@/state/accountAtoms";
import { currentTableAtom } from "@/state/table";

afterEach(cleanup);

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
  ["roulette", ["Main table"]],
  ["RABC234", ["Main table", "Roulette table"]],
])("leads to the tables you're not at from %s", async (table, rows) => {
  const store = createStore();
  store.set(currentTableAtom, table);
  store.set(accountAtom, {
    id: "player-1",
    email: null,
    name: "Guest 4821",
    canPickName: false,
  });
  render(
    <Provider store={store}>
      <TableMenu rulesLabel="Rules" />
    </Provider>,
  );

  await userEvent.click(screen.getByRole("button", { name: "Menu" }));

  const labels = screen
    .getAllByRole("menuitem")
    .map((item) => item.textContent)
    .filter((label) => /^(Main|Roulette) table$/.test(label));
  expect(labels).toEqual(rows);
});
