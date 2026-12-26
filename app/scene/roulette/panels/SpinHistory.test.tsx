// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it } from "vitest";

import { POCKETS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import { RecentNumbers } from "@/scene/roulette/hud/RecentNumbers";
import { RouletteCorner } from "@/scene/roulette/hud/RouletteCorner";
import { SpinHistoryDialog } from "@/scene/roulette/panels/SpinHistory";
import { BALL_LANDS_MS } from "@/scene/roulette/timeline/timing";
import { spinHistoryDialogAtom } from "@/state/spinHistoryDialogAtom";
import { seatNamesAtom } from "@/state/table";
import { rouletteTable, showPastPockets } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const STEP_MS = 100;

afterEach(cleanup);

/** The page's HUD at a table with these past numbers. */
function atTable(...pastPockets: ReadonlyArray<Pocket>) {
  const store = createStore();
  showPastPockets(store, pastPockets);
  store.set(seatNamesAtom, new Map([[1, "ada"]]));
  render(
    <Provider store={store}>
      <RouletteCorner />
      <RecentNumbers />
      <SpinHistoryDialog />
    </Provider>,
  );
  return { store, user: userEvent.setup() };
}

const sheet = () => screen.findByRole("dialog", { name: "Spin history" });

const listed = () =>
  within(screen.getByRole("dialog"))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent);

it("opens from the recent numbers", async () => {
  const { user } = atTable("17");

  await user.click(screen.getByRole("button", { name: "Spin history" }));

  expect(await sheet()).toBeTruthy();
});

it("opens from the menu", async () => {
  const { user } = atTable("17");
  await user.click(screen.getByRole("button", { name: "Menu" }));

  await user.click(screen.getByRole("menuitem", { name: "Spin history" }));

  expect(await sheet()).toBeTruthy();
});

it("gives focus back to the recent numbers as it closes", async () => {
  const { user } = atTable("17");
  const opener = screen.getByRole("button", { name: "Spin history" });
  await user.click(opener);
  await sheet();

  await user.keyboard("{Escape}");

  expect(document.activeElement).toBe(opener);
});

it("gives focus back to the menu's button when it opened from there", async () => {
  const { user } = atTable("17");
  const menu = screen.getByRole("button", { name: "Menu" });
  await user.click(menu);
  await user.click(screen.getByRole("menuitem", { name: "Spin history" }));
  await sheet();

  await user.keyboard("{Escape}");

  expect(document.activeElement).toBe(menu);
});

it("comes between Players and Rules in the menu", async () => {
  const { user } = atTable("17");

  await user.click(screen.getByRole("button", { name: "Menu" }));

  expect(
    screen
      .getAllByRole("menuitem")
      .slice(0, 3)
      .map(({ textContent }) => textContent),
  ).toEqual(["Players", "Spin history", "Rules"]);
});

it("has no row in the menu before a spin", async () => {
  const { user } = atTable();

  await user.click(screen.getByRole("button", { name: "Menu" }));

  expect(screen.queryByRole("menuitem", { name: "Spin history" })).toBeNull();
});

it("lists every number, each with its color in words", () => {
  const { store } = atTable("00", "17", "32", ...POCKETS);

  act(() => store.set(spinHistoryDialogAtom, true));

  expect([listed().slice(0, 3), listed().length]).toEqual([
    ["00 green", "17 black", "32 red"],
    POCKETS.length + 3,
  ]);
});

it.each([
  { color: "red", pocket: "32", lane: "col-start-1" },
  { color: "green", pocket: "00", lane: "col-start-2" },
  { color: "black", pocket: "17", lane: "col-start-3" },
] as const)("has $color in its own lane", ({ pocket, lane }) => {
  const { store } = atTable(pocket);

  act(() => store.set(spinHistoryDialogAtom, true));

  const [row] = within(screen.getByRole("dialog")).getAllByRole("listitem");
  expect(row?.firstElementChild?.classList).toContain(lane);
});

it("says past spins don't change the next one", () => {
  const { store } = atTable("17");

  act(() => store.set(spinHistoryDialogAtom, true));

  expect(
    screen.queryByText("Past spins don’t change the next one."),
  ).not.toBeNull();
});

it("says so when it's open with no spins", () => {
  const { store } = atTable();

  act(() => store.set(spinHistoryDialogAtom, true));

  expect(screen.queryByText("No spins yet.")).not.toBeNull();
});

/** The sheet, open at a table with one spin behind it, as bets lock for a spin to 32. */
async function openAtLock() {
  const table = await rouletteTable();
  await table.playRound("17");
  table.store.set(spinHistoryDialogAtom, true);
  render(
    <Provider store={table.store}>
      <SpinHistoryDialog />
    </Provider>,
  );
  const before = screen.getByRole("dialog").textContent;
  await act(() => table.betOnRed());
  await act(() => table.startSpin("32"));
  return { table, before };
}

describe("open as the wheel spins", () => {
  fakeClock();

  it("stays as it was until the ball lands", async () => {
    const { table, before } = await openAtLock();

    const seen = new Set([screen.getByRole("dialog").textContent]);
    for (let ms = 0; ms < BALL_LANDS_MS - STEP_MS; ms += STEP_MS) {
      await act(() => table.wait(STEP_MS));
      seen.add(screen.getByRole("dialog").textContent);
    }

    expect([...seen]).toEqual([before]);
  });

  it("has the number once the ball has landed", async () => {
    const { table } = await openAtLock();

    await act(() => table.wait(BALL_LANDS_MS));

    expect(listed()).toEqual(["32 red", "17 black"]);
  });
});
