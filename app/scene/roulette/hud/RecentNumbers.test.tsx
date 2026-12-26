import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { POCKETS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import { RecentNumbers } from "@/scene/roulette/hud/RecentNumbers";
import { showPastPockets } from "@/state/testing/rouletteTable";

function shownRow(pockets: ReadonlyArray<Pocket>): string {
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
  expect(shownRow([])).toBe("");
});

it("lists the newest first, each with its color in words", () => {
  expect(spoken(shownRow(["17", "32", "00", "0"]))).toEqual([
    "17 black",
    "32 red",
    "00 green",
    "0 green",
  ]);
});

it("stops at ten", () => {
  expect(spoken(shownRow(POCKETS))).toHaveLength(10);
});

it("is named for a screen reader", () => {
  expect(shownRow(["17"])).toContain('aria-label="Recent numbers"');
});

it("leaves five on a phone on its side", () => {
  const cells = shownRow(["1", "2", "3", "4", "5", "6", "7", "8"]).match(
    /<li[^>]*>/g,
  );

  expect(
    cells?.filter((cell) => !cell.includes("(height&lt;480px)]:hidden")),
  ).toHaveLength(5);
});
