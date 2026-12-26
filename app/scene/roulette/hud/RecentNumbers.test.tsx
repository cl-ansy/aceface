import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { POCKETS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import { RecentNumbers } from "@/scene/roulette/hud/RecentNumbers";
import { showPastPockets } from "@/state/testing/rouletteTable";

function shownColumn(pockets: ReadonlyArray<Pocket>): string {
  const store = createStore();
  showPastPockets(store, pockets);
  return renderToStaticMarkup(
    <Provider store={store}>
      <RecentNumbers />
    </Provider>,
  );
}

/** What a screen reader reads of each number. */
function spoken(markup: string): ReadonlyArray<string> {
  return [...markup.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, item = ""]) =>
    item.replaceAll(/<[^>]*>/g, ""),
  );
}

it("shows nothing before a spin", () => {
  expect(shownColumn([])).toBe("");
});

it("lists the newest first, each with its color in words", () => {
  expect(spoken(shownColumn(["17", "32", "00", "0"]))).toEqual([
    "17 black",
    "32 red",
    "00 green",
    "0 green",
  ]);
});

it("stops at ten", () => {
  expect(spoken(shownColumn(POCKETS))).toHaveLength(10);
});

it("is named for a screen reader", () => {
  expect(shownColumn(["17"])).toContain('aria-label="Recent numbers"');
});

it("leaves eight on a phone", () => {
  const items = shownColumn(POCKETS).match(/<li[^>]*>/g);

  expect(
    items?.filter((item) => !item.includes("max-bar:hidden")),
  ).toHaveLength(8);
});
