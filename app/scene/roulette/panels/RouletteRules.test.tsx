// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";

import { RouletteCorner } from "@/scene/roulette/hud/RouletteCorner";
import { RouletteRules } from "@/scene/roulette/panels/RouletteRules";
import { RULES_TABS, rulesDialogAtom } from "@/state/rulesDialogAtom";
import type { RulesTab } from "@/state/rulesDialogAtom";
import { rouletteTable } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

fakeClock();
afterEach(cleanup);

async function shownCorner() {
  const table = await rouletteTable();
  render(
    <Provider store={table.store}>
      <RouletteCorner />
      <RouletteRules />
    </Provider>,
  );
  // user-event waits on real timers between its events.
  vi.useRealTimers();
  return { ...table, user: userEvent.setup() };
}

it("has only Rules and Dev in a local table's menu", async () => {
  const { user } = await shownCorner();

  await user.click(screen.getByRole("button", { name: "Menu" }));

  expect(
    screen.getAllByRole("menuitem").map(({ textContent }) => textContent),
  ).toEqual(["Rules", "Dev"]);
});

it("opens the rules from the menu", async () => {
  const { user } = await shownCorner();
  await user.click(screen.getByRole("button", { name: "Menu" }));

  await user.click(screen.getByRole("menuitem", { name: "Rules" }));

  await expect
    .poll(() => screen.queryByRole("tab", { name: "Rules", selected: true }))
    .not.toBeNull();
});

const OPEN_TABS: Readonly<Record<RulesTab, string>> = {
  rules: "Rules",
  shortcuts: "Shortcuts",
  stats: "Rules",
  about: "Rules",
};

it.each(RULES_TABS)("opens on a tab it has for %s", async (tab) => {
  const { store } = await shownCorner();

  act(() => store.set(rulesDialogAtom, tab));

  expect(
    screen.queryByRole("tab", { name: OPEN_TABS[tab], selected: true }),
  ).not.toBeNull();
});
