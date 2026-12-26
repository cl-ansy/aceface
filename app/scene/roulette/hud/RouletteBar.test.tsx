// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, expect, it, vi } from "vitest";

import { SPOTS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import { RouletteBar } from "@/scene/roulette/hud/RouletteBar";
import {
  BALL_LANDS_MS,
  WATCH_LANDED_MS,
} from "@/scene/roulette/timeline/timing";
import { placeChipAtom, pointerSpotAtom } from "@/state/rouletteBets";
import { LAYOUT_INTERVAL_MS } from "@/state/rouletteBetSender";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import { rouletteTable, sharedRoulette } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const KEYS = ["Undo", "Clear", "Repeat", "Spin"] as const;
type Key = (typeof KEYS)[number];

const LETTERS: Readonly<Record<Key, string>> = {
  Undo: "u",
  Clear: "c",
  Repeat: "r",
  Spin: "s",
};

fakeClock();
afterEach(cleanup);

const key = (name: Key) => screen.getByRole("button", { name });
const canPress = (name: Key) =>
  key(name).getAttribute("aria-disabled") !== "true";
const says = (text: string) => screen.queryByText(text) !== null;

type Table = {
  readonly store: Store;
  readonly wait: (ms: number) => Promise<void>;
};

/** The bar at this table, with what a player does at it. */
function shownBar<T extends Table>(table: T) {
  render(
    <Provider store={table.store}>
      <RouletteBar />
    </Provider>,
  );
  const wait = (ms: number) => act(() => table.wait(ms));
  async function place(...spotIds: ReadonlyArray<string>) {
    act(() => {
      for (const spotId of spotIds) {
        table.store.set(placeChipAtom, spotId);
      }
    });
    await wait(0);
  }
  return {
    ...table,
    wait,
    place,
    async press(name: Key) {
      fireEvent.click(key(name));
      await wait(0);
    },
    async type(letter: string, init: KeyboardEventInit = {}) {
      fireEvent.keyDown(window, { key: letter, ...init });
      await wait(0);
    },
    aim(spotId: string | null) {
      const spot = SPOTS.find(({ id }) => id === spotId) ?? null;
      act(() => table.store.set(pointerSpotAtom, spot));
    },
  };
}

async function localBar(pocket: Pocket = "17") {
  const table = await rouletteTable(pocket);
  return { ...shownBar(table), send: vi.spyOn(table.connection, "send") };
}

it("says where to bet before anything is down", async () => {
  await localBar();

  expect(says("Bet on the layout")).toBe(true);
});

it("has every key off before anything is down", async () => {
  await localBar();

  expect(KEYS.filter(canPress)).toEqual([]);
});

it("says what you have down in all", async () => {
  const { place } = await localBar();

  await place("red", "17-20");

  expect(says("Your bet 20")).toBe(true);
});

it("says what the spot you're aiming at pays", async () => {
  const { aim } = await localBar();

  aim("17-20");

  expect(says("Pays 17 to 1")).toBe(true);
});

it("says what you have on the spot you're aiming at", async () => {
  const { place, aim } = await localBar();
  await place("17-20", "17-20");

  aim("17-20");

  expect(says("20 pays 17 to 1")).toBe(true);
});

it("says why a chip can't go on the spot you're aiming at", async () => {
  const { aim } = await localBar();
  fireEvent.click(screen.getByRole("radio", { name: "5,000 credits" }));

  aim("17");

  expect(says("Not enough credits for that.")).toBe(true);
});

it("puts down the chip you picked", async () => {
  const { place } = await localBar();
  fireEvent.click(screen.getByRole("radio", { name: "100 credits" }));

  await place("red");

  expect(says("Your bet 100")).toBe(true);
});

it("starts with 10 picked", async () => {
  await localBar();

  expect(
    screen.getByRole<HTMLInputElement>("radio", { name: "10 credits" }).checked,
  ).toBe(true);
});

const WAYS = [
  ["its button", (bar, name) => bar.press(name)],
  ["its letter", (bar, name) => bar.type(LETTERS[name])],
] as const satisfies ReadonlyArray<
  readonly [
    string,
    (bar: Awaited<ReturnType<typeof localBar>>, name: Key) => Promise<void>,
  ]
>;

it.each(WAYS)("takes back the last chip by %s", async (_, use) => {
  const bar = await localBar();
  await bar.place("red", "17");

  await use(bar, "Undo");

  expect(says("Your bet 10")).toBe(true);
});

it.each(WAYS)("takes every chip back by %s", async (_, use) => {
  const bar = await localBar();
  await bar.place("red", "17");

  await use(bar, "Clear");

  expect(says("Bet on the layout")).toBe(true);
});

it.each(WAYS)("says you're done betting by %s", async (_, use) => {
  const bar = await localBar();
  await bar.place("red");

  await use(bar, "Spin");

  expect(bar.send).toHaveBeenLastCalledWith(1, { type: "ready" });
});

it.each(WAYS)("bets the last layout again by %s", async (_, use) => {
  const bar = await localBar();
  await bar.place("red", "17-20");
  await bar.press("Spin");
  await bar.wait(BALL_LANDS_MS);
  await bar.wait(WATCH_LANDED_MS);

  await use(bar, "Repeat");

  expect(says("Your bet 20")).toBe(true);
});

it.each(["Undo", "Clear", "Repeat", "Spin"] as const)(
  "keeps the focus on %s as its press turns it off",
  async (name) => {
    const { place, press, wait } = await localBar();
    await place("red");
    if (name === "Repeat") {
      await press("Spin");
      await wait(BALL_LANDS_MS);
      await wait(WATCH_LANDED_MS);
    }
    key(name).focus();

    await press(name);

    expect([document.activeElement, canPress(name)]).toEqual([
      key(name),
      false,
    ]);
  },
);

it("leaves a letter with Ctrl to the browser", async () => {
  const { place, type } = await localBar();
  await place("red");

  await type("c", { ctrlKey: true });

  expect(says("Your bet 10")).toBe(true);
});

it("shows the shortcuts on a question mark", async () => {
  const { type, store } = await localBar();

  await type("?");

  expect(store.get(rulesDialogAtom)).toBe("shortcuts");
});

it("says there are no more bets, and no number, until the ball lands", async () => {
  const { place, press, wait } = await localBar();
  await place("red");
  await press("Spin");

  await wait(BALL_LANDS_MS - 1);

  expect([says("No more bets"), says("17 black")]).toEqual([true, false]);
});

it("has every key off while the ball rolls", async () => {
  const { place, press, wait } = await localBar();
  await place("red");
  await press("Spin");

  await wait(BALL_LANDS_MS - 1);

  expect(KEYS.filter(canPress)).toEqual([]);
});

it.each([
  ["17", "17 black", "-10"],
  ["32", "32 red", "+10"],
] as const)(
  "says where the ball landed and what it came to on %s",
  async (pocket, number, net) => {
    const { place, press, wait } = await localBar(pocket);
    await place("red");
    await press("Spin");

    await wait(BALL_LANDS_MS);

    expect([says(number), says(net)]).toEqual([true, true]);
  },
);

it("says how the spin ended before what the spot under your pointer pays", async () => {
  const { place, press, aim, wait } = await localBar();
  await place("red");
  await press("Spin");
  aim("red");

  await wait(BALL_LANDS_MS);

  expect(says("-10")).toBe(true);
});

it("says why the table refused your layout", async () => {
  const { place, refuse } = shownBar(sharedRoulette());
  await place("red");

  await act(() => refuse("insufficientBalance"));

  expect(screen.getByRole("status").textContent).toBe(
    "Not enough credits for that.",
  );
});

it("says when your last chips came too late", async () => {
  const { place, otherBets, answer, lock } = shownBar(sharedRoulette());
  await act(otherBets);
  await place("red");
  await act(answer);
  await place("17");

  await act(lock);

  expect(screen.getByRole("status").textContent).toBe(
    "Too late for your last chips",
  );
});

it("says when chips came too late for a window nobody bet in", async () => {
  const { place, press, answer, lock, wait } = shownBar(sharedRoulette());
  await place("red");
  await act(answer);
  await press("Clear");
  await wait(LAYOUT_INTERVAL_MS);
  await act(answer);
  await place("17");

  await act(lock);

  expect(screen.getByRole("status").textContent).toBe(
    "Too late for your last chips",
  );
});

it("waits for the others once you're ready", async () => {
  const { place, press, answer, otherBets } = shownBar(sharedRoulette());
  await act(otherBets);
  await place("red");
  await act(answer);
  await press("Spin");

  await act(answer);

  expect(says("Waiting for the others")).toBe(true);
});
