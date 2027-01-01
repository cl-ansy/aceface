// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";

import { RouletteMenu } from "@/scene/roulette/hud/RouletteMenu";
import { RouletteRules } from "@/scene/roulette/panels/RouletteRules";
import { RULES_TABS, rulesDialogAtom } from "@/state/rulesDialogAtom";
import type { RulesTab } from "@/state/rulesDialogAtom";
import { rouletteTable } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

fakeClock();
afterEach(cleanup);

async function shownMenu() {
  const table = await rouletteTable();
  render(
    <Provider store={table.store}>
      <RouletteMenu />
      <RouletteRules />
    </Provider>,
  );
  // user-event waits on real timers between its events.
  vi.useRealTimers();
  return { ...table, user: userEvent.setup() };
}

it("has only Rules and Settings in a local table's menu", async () => {
  const { user } = await shownMenu();

  await user.click(screen.getByRole("button", { name: "Menu" }));

  expect(
    screen.getAllByRole("menuitem").map(({ textContent }) => textContent),
  ).toEqual(["Rules", "Settings"]);
});

it("opens the rules from the menu", async () => {
  const { user } = await shownMenu();
  await user.click(screen.getByRole("button", { name: "Menu" }));

  await user.click(screen.getByRole("menuitem", { name: "Rules" }));

  await expect
    .poll(() => screen.queryByRole("tab", { name: "Rules", selected: true }))
    .not.toBeNull();
});

const OPEN_TABS: Readonly<Record<RulesTab, string>> = {
  rules: "Rules",
  shortcuts: "Shortcuts",
  about: "About",
};

it.each(RULES_TABS)("opens on a tab it has for %s", async (tab) => {
  const { store } = await shownMenu();

  act(() => store.set(rulesDialogAtom, tab));

  expect(
    screen.queryByRole("tab", { name: OPEN_TABS[tab], selected: true }),
  ).not.toBeNull();
});
