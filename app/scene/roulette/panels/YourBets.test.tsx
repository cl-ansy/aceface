// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { RouletteCorner } from "@/scene/roulette/hud/RouletteCorner";
import {
  YourBetsDialog,
  YourBetsPanel,
} from "@/scene/roulette/panels/YourBets";
import { BALL_LANDS_MS } from "@/scene/roulette/timeline/timing";
import { betsDialogAtom } from "@/state/betsDialogAtom";
import { clearBetsAtom, placeChipAtom, spinAtom } from "@/state/rouletteBets";
import { seatNamesAtom } from "@/state/table";
import { rouletteTable } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const SCROLLED_PX = 66;

fakeClock();
afterEach(cleanup);

/** What's here at a table where you've tapped these spots. */
async function shown(children: ReactNode, ...spotIds: ReadonlyArray<string>) {
  const table = await rouletteTable("17");
  for (const spotId of spotIds) {
    table.store.set(placeChipAtom, spotId);
  }
  render(<Provider store={table.store}>{children}</Provider>);
  return table;
}

/** The corner's menu, open. A real mouse can't run on the fake clock. */
async function openMenu(...spotIds: ReadonlyArray<string>) {
  const { store } = await shown(
    <>
      <RouletteCorner />
      <YourBetsDialog />
    </>,
    ...spotIds,
  );
  act(() => store.set(seatNamesAtom, new Map([[1, "ada"]])));
  vi.useRealTimers();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Menu" }));
  return { store, user };
}

const listed = () =>
  screen
    .getAllByRole("listitem")
    .map(({ children }) => [...children].map(({ textContent }) => textContent));

it("lists each bet with its amount and what it pays", async () => {
  await shown(<YourBetsPanel />, "17-20", "red", "red");

  expect(listed()).toEqual([
    ["Red", "20", "1 to 1"],
    ["17 and 20", "10", "17 to 1"],
  ]);
});

it("has the total over the list", async () => {
  await shown(<YourBetsPanel />, "17-20", "red", "red");

  expect(screen.getByRole("heading").parentElement?.textContent).toBe(
    "Your bets30",
  );
});

it("says what a winning bet won", async () => {
  const table = await shown(<YourBetsPanel />, "17", "red");
  act(() => table.store.set(spinAtom));
  await act(() => table.wait(0));
  await act(() => table.wait(0));

  await act(() => table.wait(BALL_LANDS_MS));

  expect(listed()).toEqual([
    ["Number 17", "10", "35 to 1", "+350"],
    ["Red", "10", "1 to 1"],
  ]);
});

/** The panel or the sheet at a table with two bets down, its list scrolled. */
async function scrolledDown(isDialog: boolean) {
  const table = await shown(
    isDialog ? <YourBetsDialog /> : <YourBetsPanel />,
    "17",
    "red",
  );
  if (isDialog) {
    act(() => table.store.set(betsDialogAtom, true));
  }
  screen.getByRole("list").scrollTop = SCROLLED_PX;
  return table;
}

it.each([
  { where: "panel", isDialog: false },
  { where: "sheet", isDialog: true },
])(
  "goes back to the top of the $where as the ball lands",
  async ({ isDialog }) => {
    const table = await scrolledDown(isDialog);
    act(() => table.store.set(spinAtom));
    await act(() => table.wait(0));
    await act(() => table.wait(0));

    await act(() => table.wait(BALL_LANDS_MS));

    expect(screen.getByRole("list").scrollTop).toBe(0);
  },
);

it("stays where you scrolled it as you bet", async () => {
  const table = await scrolledDown(false);

  act(() => table.store.set(placeChipAtom, "5"));

  expect(screen.getByRole("list").scrollTop).toBe(SCROLLED_PX);
});

it("isn't there with nothing down", async () => {
  await shown(<YourBetsPanel />);

  expect(screen.queryByRole("list")).toBeNull();
});

it("is a Tab stop, so the keyboard can scroll it", async () => {
  await shown(<YourBetsPanel />, "17");

  expect(screen.getByRole("list").tabIndex).toBe(0);
});

it("opens from the menu", async () => {
  const { user } = await openMenu("17");

  await user.click(screen.getByRole("menuitem", { name: "Your bets" }));

  const dialog = await screen.findByRole("dialog", { name: "Your bets" });
  expect(within(dialog).queryByText("35 to 1")).not.toBeNull();
});

it("comes before Players and Rules in the menu", async () => {
  await openMenu("17");

  const rows = screen.getAllByRole("menuitem");

  expect(rows.slice(0, 3).map(({ textContent }) => textContent)).toEqual([
    "Your bets",
    "Players",
    "Rules",
  ]);
});

it("has no row in the menu with nothing down", async () => {
  await openMenu();

  expect(screen.queryByRole("menuitem", { name: "Your bets" })).toBeNull();
});

it("says so when the list empties while it's open", async () => {
  const { store, user } = await openMenu("17");
  await user.click(screen.getByRole("menuitem", { name: "Your bets" }));
  await screen.findByRole("dialog");

  act(() => store.set(clearBetsAtom));

  expect(screen.queryByText("You have no bets down.")).not.toBeNull();
});
