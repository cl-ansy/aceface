import type { Store } from "jotai";
import { describe, expect, it } from "vitest";

import { tableStatsAtom } from "@/state/blackjackAtoms";
import {
  BALL_LANDS_MS,
  WHEEL_STOPS_MS,
} from "@/scene/roulette/timeline/timing";
import { askedMarkerAtom, sendActionAtom } from "@/state/sending";
import { rouletteTable } from "@/state/testing/rouletteTable";
import {
  BALANCE_CENTS,
  bet,
  BET_CENTS,
  fakeClock,
  LANDED_MS,
  sharedTable,
  STEP_MS,
  YOU,
} from "@/state/testing/sharedTable";
import { walletAtom } from "@/state/wallet";

const YOU_AT_ROULETTE = 1;

fakeClock();

function shownWorth(store: Store): number | undefined {
  return store.get(walletAtom)?.netWorthCents;
}

/** A wallet request that's still out, which lets a report through before other seats' chips have landed. */
function leaveMarkerOut(store: Store): void {
  store.set(askedMarkerAtom, Symbol("marker"));
}

describe("your net worth at blackjack", () => {
  const AFTER_CENTS = BALANCE_CENTS + BET_CENTS;

  /** The table has settled your 19 against 17 and reported it, and none of it has landed. */
  function wonUnseen({ hasMarkerOut = false } = {}) {
    const table = sharedTable({ seats: [YOU, 5] });
    table.report(0, { netWorthCents: BALANCE_CENTS });
    table.play(bet(YOU), bet(5));
    table.wait(LANDED_MS);
    table.play({ type: "stand", seat: YOU }, { type: "stand", seat: 5 });
    if (hasMarkerOut) {
      leaveMarkerOut(table.store);
    }
    table.report(0, { netWorthCents: AFTER_CENTS });
    return table;
  }

  /** What's shown in each frame before the round's end lands. */
  function worthsUntilLanded({ store, wait }: ReturnType<typeof wonUnseen>) {
    const seen = [];
    for (
      let ms = 0;
      store.get(tableStatsAtom).rounds === 0 && ms < LANDED_MS;
      ms += STEP_MS
    ) {
      seen.push(shownWorth(store));
      wait(STEP_MS);
    }
    return seen;
  }

  it.each([false, true])(
    "stays as it was until the round lands, with a marker out: %s",
    (hasMarkerOut) => {
      const seen = worthsUntilLanded(wonUnseen({ hasMarkerOut }));

      expect(seen.length).toBeGreaterThan(1);
      expect(new Set(seen)).toEqual(new Set([BALANCE_CENTS]));
    },
  );

  it.each([false, true])(
    "stays as it was until a hand you left lands, with a reconnect before that: %s",
    (hasReconnected) => {
      const table = sharedTable({ seats: [YOU, 5] });
      table.report(0, { netWorthCents: BALANCE_CENTS });
      table.play(bet(YOU), bet(5));
      table.wait(LANDED_MS);
      table.play({ type: "leave", seat: YOU });
      if (hasReconnected) {
        table.snapshot();
      }
      table.play({ type: "stand", seat: 5 });
      table.report(AFTER_CENTS, { netWorthCents: AFTER_CENTS });

      const seen = worthsUntilLanded(table);

      expect(seen.length).toBeGreaterThan(1);
      expect(new Set(seen)).toEqual(new Set([BALANCE_CENTS]));
      expect(shownWorth(table.store)).toBe(AFTER_CENTS);
    },
  );

  it("has the round once it lands", () => {
    const table = wonUnseen();

    worthsUntilLanded(table);

    expect(shownWorth(table.store)).toBe(AFTER_CENTS);
  });
});

type RouletteTable = Awaited<ReturnType<typeof rouletteTable>>;

/** A bet on red has won, and the ball has just started to roll. */
async function wonSpinUnseen({
  hasMarkerOut = false,
} = {}): Promise<RouletteTable> {
  const table = await rouletteTable("32");
  await table.betOnRed();
  if (hasMarkerOut) {
    leaveMarkerOut(table.store);
    table.connection.send(YOU_AT_ROULETTE, { type: "ready" });
    await table.delivered();
  } else {
    await table.startSpin();
  }
  return table;
}

async function worthsWhileRolling({ store, wait }: RouletteTable) {
  const seen = [shownWorth(store)];
  for (let ms = STEP_MS; ms < BALL_LANDS_MS; ms += STEP_MS) {
    await wait(STEP_MS);
    seen.push(shownWorth(store));
  }
  return new Set(seen);
}

describe("your net worth at roulette", () => {
  it.each([false, true])(
    "stays as it was while the ball rolls, with a marker out: %s",
    async (hasMarkerOut) => {
      const table = await wonSpinUnseen({ hasMarkerOut });

      expect(await worthsWhileRolling(table)).toEqual(new Set([BALANCE_CENTS]));
    },
  );

  it("stays as it was when you leave while the ball rolls", async () => {
    const table = await wonSpinUnseen();
    table.store.set(sendActionAtom, { type: "leave" });
    await table.delivered();

    expect(await worthsWhileRolling(table)).toEqual(new Set([BALANCE_CENTS]));
  });

  it("has the spin once the ball lands", async () => {
    const table = await wonSpinUnseen();

    await table.wait(WHEEL_STOPS_MS);

    expect(shownWorth(table.store)).toBe(BALANCE_CENTS + BET_CENTS);
  });
});
