// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
