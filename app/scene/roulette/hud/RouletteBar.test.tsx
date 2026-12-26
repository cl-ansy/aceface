// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";

import type { Pocket } from "@aceface/engine/roulette";

import { RouletteBar } from "@/scene/roulette/hud/RouletteBar";
import { BALL_LANDS_MS } from "@/scene/roulette/timeline/timing";
import { rouletteTable } from "@/state/testing/rouletteTable";
import { fakeClock } from "@/state/testing/sharedTable";

const BET = "Bet 10 on red";
const SPIN = "Spin";

fakeClock();
afterEach(cleanup);

const key = (name: string) => screen.getByRole("button", { name });
const canPress = (name: string) => !key(name).hasAttribute("disabled");

/** The bar at a local table where every spin lands on `pocket`. */
async function shownBar(pocket: Pocket = "17") {
  const table = await rouletteTable(pocket);
  render(
    <Provider store={table.store}>
      <RouletteBar />
    </Provider>,
  );
  return {
    ...table,
    async press(name: string) {
      await act(async () => {
        fireEvent.click(key(name));
        await table.wait(0);
      });
    },
    wait: (ms: number) => act(() => table.wait(ms)),
  };
}

it("asks for a bet before anything is down", async () => {
  await shownBar();

  expect(screen.queryByText("Place a bet")).not.toBeNull();
});

it("sends the bet", async () => {
  const { connection, press } = await shownBar();
  const send = vi.spyOn(connection, "send");

  await press(BET);

  expect(send).toHaveBeenCalledWith(1, {
    type: "setBets",
    bets: { red: 1000 },
  });
});

it("sends that you're ready to spin", async () => {
  const { connection, press } = await shownBar();
  await press(BET);
  const send = vi.spyOn(connection, "send");

  await press(SPIN);

  expect(send).toHaveBeenCalledWith(1, { type: "ready" });
});

it("can't spin with nothing down", async () => {
  await shownBar();

  expect(canPress(SPIN)).toBe(false);
});

it("can't bet again with a bet down", async () => {
  const { press } = await shownBar();

  await press(BET);

  expect(canPress(BET)).toBe(false);
});

it("says what you have down", async () => {
  const { press } = await shownBar();

  await press(BET);

  expect(screen.queryByText("Your bet 10 on red")).not.toBeNull();
});

it("says there are no more bets, and no number, until the ball lands", async () => {
  const { press, wait } = await shownBar();
  await press(BET);
  await press(SPIN);

  await wait(BALL_LANDS_MS - 1);

  expect(document.body.textContent).toBe(`No more bets${BET}${SPIN}`);
});

it("has its keys off while the ball rolls", async () => {
  const { press, wait } = await shownBar();
  await press(BET);
  await press(SPIN);

  await wait(BALL_LANDS_MS - 1);

  expect([canPress(BET), canPress(SPIN)]).toEqual([false, false]);
});

it.each([
  ["17", "17 black", "-10"],
  ["32", "32 red", "+10"],
] as const)(
  "says where the ball landed and what it came to on %s",
  async (pocket, number, net) => {
    const { press, wait } = await shownBar(pocket);
    await press(BET);
    await press(SPIN);

    await wait(BALL_LANDS_MS);

    expect(document.body.textContent).toBe(`${number}${net}${BET}${SPIN}`);
  },
);

it("takes the next bet once the ball has landed", async () => {
  const { press, wait } = await shownBar();
  await press(BET);
  await press(SPIN);

  await wait(BALL_LANDS_MS);

  expect(canPress(BET)).toBe(true);
});
