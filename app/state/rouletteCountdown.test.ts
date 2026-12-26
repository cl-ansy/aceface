import { expect, it, vi } from "vitest";

import { BALL_LANDS_MS } from "@/scene/roulette/timeline/timing";
import { TIME_WARNING_SECONDS } from "@/state/countSecondsLeft";
import {
  isYourMoveAtom,
  rouletteCountdownAtom,
  rouletteSecondsLeftAtom,
  rouletteTimeWarningAtom,
} from "@/state/rouletteCountdown";
import { placeChipAtom, spinAtom } from "@/state/rouletteBets";
import { rouletteTable, sharedRoulette } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const WINDOW_MS = 30_000;

fakeClock();

/** A window that opens as the page's clock reads 0, which is where the table's stands. */
async function windowOpen() {
  vi.setSystemTime(0);
  const table = sharedRoulette();
  await table.otherBets();
  return table;
}

it("counts down the window someone's first bet opens", async () => {
  const { store } = await windowOpen();

  expect(store.get(rouletteCountdownAtom)).toEqual({
    timer: "betting",
    at: WINDOW_MS,
    lengthMs: WINDOW_MS,
    isYours: true,
  });
});

it("has none before anyone bets", () => {
  const { store } = sharedRoulette();

  expect(store.get(rouletteCountdownAtom)).toBeNull();
});

it("is someone else's once you're ready", async () => {
  const { store, answer, shown } = await windowOpen();
  store.set(placeChipAtom, "red");
  store.set(spinAtom);
  await shown();
  await answer();

  await answer();

  expect(store.get(rouletteCountdownAtom)?.isYours).toBe(false);
});

it("has none while the ball rolls", async () => {
  const { store, lock, wait } = await windowOpen();

  await lock();
  await wait(BALL_LANDS_MS - 1);

  expect(store.get(rouletteCountdownAtom)).toBeNull();
});

it("has none while the link is down", async () => {
  const { store, status } = await windowOpen();

  status("reconnecting");

  expect(store.get(rouletteCountdownAtom)).toBeNull();
});

it("has none at a table with no time limits", async () => {
  const { store, betOnRed } = await rouletteTable();

  await betOnRed();

  expect(store.get(rouletteCountdownAtom)).toBeNull();
});

it("waits for you at a table with no time limits", async () => {
  const { store } = await rouletteTable();

  expect(store.get(isYourMoveAtom)).toBe(true);
});

it("counts the whole seconds left", async () => {
  const { store, wait } = await windowOpen();

  await wait(WINDOW_MS - 4500);

  expect(store.get(rouletteSecondsLeftAtom)).toBe(5);
});

it("warns you once your time is running out", async () => {
  const { store, wait } = await windowOpen();

  await wait(WINDOW_MS - TIME_WARNING_SECONDS * 1000);

  expect(store.get(rouletteTimeWarningAtom)).toEqual({
    timer: "betting",
    seconds: TIME_WARNING_SECONDS,
  });
});
