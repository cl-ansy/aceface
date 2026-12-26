// @vitest-environment happy-dom
import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SPOTS } from "@aceface/engine/roulette";

import { LayoutButtons } from "@/scene/roulette/hud/LayoutButtons";
import {
  aimedSpotAtom,
  layoutBetsAtom,
  placeChipAtom,
  pointerSpotAtom,
} from "@/state/rouletteBets";
import { announcementAtom } from "@/state/table";
import { rouletteTable } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const LANDSCAPE = { width: 1440, height: 900 };
const UPRIGHT = { width: 390, height: 844 };

fakeClock();

beforeEach(() => screenOf(LANDSCAPE));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function screenOf({ width, height }: typeof LANDSCAPE) {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
}

async function shownLayout() {
  const table = await rouletteTable("17");
  render(
    <Provider store={table.store}>
      <LayoutButtons />
    </Provider>,
  );
  return table;
}

/** A real keyboard at the layout, which can't run on the fake clock. */
async function typedLayout() {
  const table = await shownLayout();
  vi.useRealTimers();
  return { ...table, user: userEvent.setup() };
}

const focused = () => document.activeElement?.textContent;

function focusOn(name: string) {
  act(() => screen.getByRole("button", { name }).focus());
}

it("has a button for every spot", async () => {
  await shownLayout();

  expect(screen.getAllByRole("button")).toHaveLength(SPOTS.length);
});

it("is one Tab stop", async () => {
  await shownLayout();

  const stops = screen
    .getAllByRole("button")
    .filter((button) => button.tabIndex === 0);

  expect(stops).toHaveLength(1);
});

it.each([
  ["17", "17, pays 35 to 1"],
  ["17-20", "17 and 20, pays 17 to 1"],
  ["red", "Red, pays 1 to 1"],
])("names %s by what it covers and pays", async (_, name) => {
  await shownLayout();

  expect(screen.queryByRole("button", { name })).not.toBeNull();
});

it("says what you have on a spot", async () => {
  const { store } = await shownLayout();

  act(() => store.set(placeChipAtom, "17-20"));

  expect(
    screen.queryByRole("button", { name: "17 and 20, pays 17 to 1, 10 down" }),
  ).not.toBeNull();
});

it.each([
  ["ArrowRight", LANDSCAPE, "17 and 20, pays 17 to 1"],
  ["ArrowUp", LANDSCAPE, "17 and 18, pays 17 to 1"],
  ["ArrowDown", UPRIGHT, "17 and 20, pays 17 to 1"],
  ["ArrowRight", UPRIGHT, "17 and 18, pays 17 to 1"],
])("goes the way %s points on a screen of %o", async (arrow, size, name) => {
  screenOf(size);
  const { user } = await typedLayout();
  focusOn("17, pays 35 to 1");

  await user.keyboard(`{${arrow}}`);

  expect(focused()).toBe(name);
});

it("aims at the spot it's on", async () => {
  const { store } = await shownLayout();

  focusOn("17, pays 35 to 1");

  expect(store.get(aimedSpotAtom)?.id).toBe("17");
});

it("takes the light from a mouse left on the layout", async () => {
  const { store } = await shownLayout();
  act(() => store.set(pointerSpotAtom, SPOTS[0]!));

  focusOn("17, pays 35 to 1");

  expect(store.get(aimedSpotAtom)?.id).toBe("17");
});

it("has its spot lit again once a mouse leaves the layout", async () => {
  const { store } = await shownLayout();
  focusOn("17, pays 35 to 1");
  act(() => store.set(pointerSpotAtom, SPOTS[0]!));

  act(() => store.set(pointerSpotAtom, null));

  expect(store.get(aimedSpotAtom)?.id).toBe("17");
});

it.each(["Alt", "Control", "Meta"])(
  "leaves %s and an arrow to the browser",
  async (modifier) => {
    const { user } = await typedLayout();
    focusOn("17, pays 35 to 1");

    await user.keyboard(`{${modifier}>}{ArrowLeft}{/${modifier}}`);

    expect(focused()).toBe("17, pays 35 to 1");
  },
);

it.each(["{Enter}", " "])("places a chip on [%s]", async (press) => {
  const { store, user } = await typedLayout();
  focusOn("17, pays 35 to 1");

  await user.keyboard(press);

  expect(store.get(layoutBetsAtom)).toEqual({ 17: 1000 });
});

it("places one chip while Enter is held", async () => {
  const { store, user } = await typedLayout();
  focusOn("17, pays 35 to 1");

  await user.keyboard("{Enter>5/}");

  expect(store.get(layoutBetsAtom)).toEqual({ 17: 1000 });
});

it("takes a chip back on Backspace", async () => {
  const { store, user } = await typedLayout();
  act(() => store.set(placeChipAtom, "17"));
  act(() => store.set(placeChipAtom, "17"));
  focusOn("17, pays 35 to 1, 20 down");

  await user.keyboard("{Backspace}");

  expect(store.get(layoutBetsAtom)).toEqual({ 17: 1000 });
});

it("takes one chip back while Backspace is held", async () => {
  const { store, user } = await typedLayout();
  act(() => store.set(placeChipAtom, "17"));
  act(() => store.set(placeChipAtom, "17"));
  act(() => store.set(placeChipAtom, "17"));
  focusOn("17, pays 35 to 1, 30 down");

  await user.keyboard("{Backspace>5/}");

  expect(store.get(layoutBetsAtom)).toEqual({ 17: 2000 });
});

it("has what a chip did read out", async () => {
  const { store, user } = await typedLayout();
  act(() => store.set(placeChipAtom, "red"));
  focusOn("17 and 20, pays 17 to 1");

  await user.keyboard("{Enter}");

  expect(store.get(announcementAtom)?.text).toBe(
    "10 on 17 and 20. 20 down in all.",
  );
});

it("keeps its focus while bets are locked", async () => {
  const { store, startSpin, wait } = await shownLayout();
  act(() => store.set(placeChipAtom, "red"));
  focusOn("17, pays 35 to 1");

  await act(() => wait(0));
  await act(() => startSpin());

  expect([
    focused(),
    document.activeElement?.getAttribute("aria-disabled"),
  ]).toEqual(["17, pays 35 to 1", "true"]);
});
