import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import type { Pocket } from "@aceface/engine/roulette";

import { RecentNumbers } from "@/scene/roulette/hud/RecentNumbers";
import { recentPocketsAtom } from "@/state/rouletteAtoms";

function shownRow(pockets: ReadonlyArray<Pocket>): string {
  const store = createStore();
  store.set(recentPocketsAtom, pockets);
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

it("is named for a screen reader", () => {
  expect(shownRow(["17"])).toContain('aria-label="Recent numbers"');
});
