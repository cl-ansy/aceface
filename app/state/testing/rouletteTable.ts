import { createStore } from "jotai";
import { vi } from "vitest";

import { POCKETS } from "@aceface/engine/roulette";
import type { Pocket } from "@aceface/engine/roulette";

import { createLocalTable } from "@/connection/LocalTable";
import { localRoulette } from "@/connection/roulette";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import { WHEEL_STOPS_MS } from "@/scene/roulette/timeline/timing";
import { bindRouletteTable } from "@/state/bindRouletteTable";
import { sendActionAtom } from "@/state/sending";

export const BET_CENTS = 1000;

/** Lets a local table's messages arrive, which come on a microtask. */
async function delivered(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

/**
 * You at a real local table, with every spin landing where the test says. It
 * needs the fake clock.
 */
export async function rouletteTable(startPocket: Pocket = "32") {
  let pocket = startPocket;
  const connection = createLocalTable({
    ...localRoulette(),
    randomInt: () => POCKETS.indexOf(pocket),
  });
  const store = createStore();
  const timeline = createTimeline({ onWake: () => undefined });
  const unbind = bindRouletteTable(store, connection, timeline);
  await delivered();

  const table = {
    store,
    connection,
    timeline,
    unbind,
    delivered,
    async betOnRed() {
      store.set(sendActionAtom, { type: "setBets", bets: { red: BET_CENTS } });
      await delivered();
      timeline.advance(performance.now());
    },
    async startSpin(to: Pocket = pocket) {
      pocket = to;
      store.set(sendActionAtom, { type: "ready" });
      await delivered();
      timeline.advance(performance.now());
    },
    /** Lets the scene play for this long. */
    async wait(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      timeline.advance(performance.now());
    },
    /** Plays a whole round with a bet on red. */
    async playRound(to: Pocket) {
      await table.betOnRed();
      await table.startSpin(to);
      await table.wait(WHEEL_STOPS_MS);
    },
  };
  return table;
}
