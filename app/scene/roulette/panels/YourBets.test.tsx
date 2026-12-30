// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SPOTS } from "@aceface/engine/roulette";

import { BAR_ID } from "@/lib/barFocus";
import { RouletteBar } from "@/scene/roulette/hud/RouletteBar";
import {
  YourBetsDialog,
  YourBetsOverBar,
  YourBetsPanel,
} from "@/scene/roulette/panels/YourBets";
import { RESULTS_HOLD_MS } from "@/scene/common/timeline/resultsHold";
import {
  BALL_LANDS_MS,
  WATCH_LANDED_MS,
} from "@/scene/roulette/timeline/timing";
import { betsDialogAtom } from "@/state/betsDialogAtom";
import {
  clearBetsAtom,
  placeChipAtom,
  pointerSpotAtom,
  spinAtom,
} from "@/state/rouletteBets";
import { isWatchingWheelAtom } from "@/state/rouletteAtoms";
import { rouletteTable } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const SCROLLED_PX = 66;

fakeClock();
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** What's here at a table where you've tapped these spots. */
async function shown(children: ReactNode, ...spotIds: ReadonlyArray<string>) {
  const table = await rouletteTable("17");
  for (const spotId of spotIds) {
    table.store.set(placeChipAtom, spotId);
  }
  render(<Provider store={table.store}>{children}</Provider>);
  return table;
}

/** The bar and the sheet its plate opens. A real mouse can't run on the fake clock. */
async function besideSheet(...spotIds: ReadonlyArray<string>) {
  const { store } = await shown(
    <>
      <RouletteBar />
      <YourBetsDialog />
    </>,
    ...spotIds,
  );
  vi.useRealTimers();
  return { store, user: userEvent.setup() };
}

const plateButton = (name: string) => screen.queryByRole("button", { name });

type Table = Awaited<ReturnType<typeof shown>>;

/** Locks your bets, and has the ball rolling. */
async function spin({ store, wait }: Table) {
  act(() => store.set(spinAtom));
  await act(() => wait(0));
  await act(() => wait(0));
}

const listed = () =>
  screen
    .getAllByRole("listitem")
    .map(({ children }) => [...children].map(({ textContent }) => textContent));

it("lists each bet with its amount and what it pays", async () => {
  await shown(<YourBetsPanel />, "17-20", "red", "red");

  expect(listed()).toEqual([
    ["Red", "1 to 1", "20"],
    ["17 and 20", "17 to 1", "10"],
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
  await spin(table);

  await act(() => table.wait(BALL_LANDS_MS));

  expect(listed()).toEqual([
    ["Number 17", "35 to 1", "10", "+350"],
    ["Red", "1 to 1", "10"],
  ]);
});

it.each([
  { where: "column", panel: <YourBetsPanel /> },
  { where: "panel above the bar", panel: <YourBetsOverBar /> },
])(
  "goes back to the top of the $where as the ball lands",
  async ({ panel }) => {
    const table = await shown(panel, "17", "red");
    await spin(table);
    screen.getByRole("list").scrollTop = SCROLLED_PX;

    await act(() => table.wait(BALL_LANDS_MS));

    expect(screen.getByRole("list").scrollTop).toBe(0);
  },
);

it("stays where you scrolled it as you bet", async () => {
  const table = await shown(<YourBetsPanel />, "17", "red");
  screen.getByRole("list").scrollTop = SCROLLED_PX;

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

it("opens from the bar's plate", async () => {
  const { user } = await besideSheet("17");

  await user.click(plateButton("Your bet 10")!);

  const dialog = await screen.findByRole("dialog", { name: "Your bets" });
  expect(within(dialog).queryByText("35 to 1")).not.toBeNull();
});

it("gives focus back to the plate as it closes", async () => {
  const { user } = await besideSheet("17");
  await user.click(plateButton("Your bet 10")!);
  await screen.findByRole("dialog");

  await user.keyboard("{Escape}");

  expect(document.activeElement).toBe(plateButton("Your bet 10"));
});

it("has no button on the plate while nothing is down", async () => {
  await besideSheet();

  expect(document.querySelector("[aria-haspopup=dialog]")).toBeNull();
});

it("has no button on the plate while it says what a spot pays", async () => {
  const { store } = await besideSheet("17");
  const red = SPOTS.find(({ id }) => id === "red") ?? null;

  act(() => store.set(pointerSpotAtom, red));

  expect([
    screen.queryByText("Pays 1 to 1") !== null,
    plateButton("Pays 1 to 1"),
  ]).toEqual([true, null]);
});

it("says so when the list empties while it's open", async () => {
  const { store, user } = await besideSheet("17");
  await user.click(plateButton("Your bet 10")!);
  await screen.findByRole("dialog");

  act(() => store.set(clearBetsAtom));

  expect(screen.queryByText("You have no bets down.")).not.toBeNull();
});

describe("above the bar", () => {
  it("isn't there while you bet", async () => {
    await shown(<YourBetsOverBar />, "17");

    expect(screen.queryByRole("list")).toBeNull();
  });

  it("shows as bets lock", async () => {
    const table = await shown(<YourBetsOverBar />, "17", "red");

    await spin(table);

    expect(listed()).toEqual([
      ["Number 17", "35 to 1", "10"],
      ["Red", "1 to 1", "10"],
    ]);
  });

  it("isn't there for a spin you have nothing on", async () => {
    const { store } = await shown(<YourBetsOverBar />);

    act(() => store.set(isWatchingWheelAtom, true));

    expect(screen.queryByRole("list")).toBeNull();
  });

  it("takes no focus as it appears", async () => {
    const table = await shown(<YourBetsOverBar />, "17");

    await spin(table);

    expect(document.activeElement).toBe(document.body);
  });
});

/** A list and the bar at a table with a bet on 17. */
async function besideBar(panel: ReactNode) {
  return shown(
    <>
      {panel}
      <section id={BAR_ID} tabIndex={-1}>
        <button type="button">Leave</button>
      </section>
    </>,
    "17",
  );
}

describe("the keyboard's focus", () => {
  it("goes from the panel above the bar to the bar after the spin", async () => {
    const table = await besideBar(<YourBetsOverBar />);
    await spin(table);
    act(() => screen.getByRole("list").focus());
    await act(() => table.wait(BALL_LANDS_MS));

    await act(() => table.wait(WATCH_LANDED_MS));

    expect(document.activeElement?.id).toBe(BAR_ID);
  });

  it("goes from the column to the bar as the list empties", async () => {
    const { store } = await besideBar(<YourBetsPanel />);
    act(() => screen.getByRole("list").focus());

    act(() => store.set(clearBetsAtom));

    expect(document.activeElement?.id).toBe(BAR_ID);
  });

  it("goes from the column to the bar as the window hides it after a spin", async () => {
    const { store } = await besideBar(<YourBetsPanel />);
    act(() => store.set(isWatchingWheelAtom, true));
    act(() => screen.getByRole("list").focus());
    vi.spyOn(Element.prototype, "checkVisibility").mockReturnValue(false);

    act(() => store.set(isWatchingWheelAtom, false));

    expect(document.activeElement?.id).toBe(BAR_ID);
  });

  it("stays on the column where it still shows after a spin", async () => {
    const { store } = await besideBar(<YourBetsPanel />);
    act(() => store.set(isWatchingWheelAtom, true));
    act(() => screen.getByRole("list").focus());
    vi.spyOn(Element.prototype, "checkVisibility").mockReturnValue(true);

    act(() => store.set(isWatchingWheelAtom, false));

    expect(document.activeElement).toBe(screen.getByRole("list"));
  });

  it("stays where it is when the list doesn't have it", async () => {
    const table = await besideBar(<YourBetsOverBar />);
    await spin(table);
    const leave = screen.getByRole("button", { name: "Leave" });
    act(() => leave.focus());
    await act(() => table.wait(BALL_LANDS_MS));

    await act(() => table.wait(WATCH_LANDED_MS));

    expect(document.activeElement).toBe(leave);
  });
});

it("goes from the plate to the bar once it no longer says your bet", async () => {
  const table = await shown(<RouletteBar />, "17");
  act(() => plateButton("Your bet 10")!.focus());

  await spin(table);

  expect(document.activeElement?.id).toBe(BAR_ID);
});

describe("the sheet", () => {
  it("closes as bets lock", async () => {
    const table = await shown(<YourBetsDialog />, "17");
    act(() => table.store.set(betsDialogAtom, true));

    await spin(table);

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays closed after the spin", async () => {
    const table = await shown(<YourBetsDialog />, "17");
    act(() => table.store.set(betsDialogAtom, true));
    await spin(table);
    await act(() => table.wait(BALL_LANDS_MS));

    await act(() => table.wait(WATCH_LANDED_MS));

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays open with the results when the ball lands at once", async () => {
    const table = await shown(<YourBetsDialog />, "17");
    table.timeline.setInstant("reducedMotion", true, performance.now());
    act(() => table.store.set(betsDialogAtom, true));

    await spin(table);

    expect(listed()).toEqual([["Number 17", "35 to 1", "10", "+350"]]);
  });

  it("stays open with no bets once the results are cleared", async () => {
    const table = await shown(<YourBetsDialog />, "17");
    table.timeline.setInstant("reducedMotion", true, performance.now());
    act(() => table.store.set(betsDialogAtom, true));
    await spin(table);
    act(() => screen.getByRole("list").focus());

    await act(() => table.wait(RESULTS_HOLD_MS));

    expect(screen.getByRole("dialog").textContent).toContain(
      "You have no bets down.",
    );
  });
});
