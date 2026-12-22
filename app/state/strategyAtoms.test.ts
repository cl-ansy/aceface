import { createStore } from "jotai";
import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import {
  displayedViewAtom,
  sendIntentAtom,
  strategyStatsAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import {
  chartSpotAtom,
  hintAtom,
  strategyPanelAtom,
} from "@/state/strategyAtoms";

const SEAT = 3;
const BET_CENTS = 1000;
// You get 5-6 against the dealer's 6 up.
const ELEVEN_V_SIX: Hand = ["H5", "D6", "S6", "CT"];

function storeOnYourTurn({ caughtUp = true } = {}) {
  const seated = seatedTable([SEAT], { shoeTop: ELEVEN_V_SIX });
  const dealt = applied(seated, {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  }).state;
  const store = createStore();
  store.set(tableViewAtom, viewFor(dealt, SEAT));
  store.set(
    displayedViewAtom,
    publicView(viewFor(caughtUp ? dealt : seated, SEAT)),
  );
  return store;
}

describe("hintAtom", () => {
  it("is off until the panel opens", () => {
    expect(storeOnYourTurn().get(hintAtom)).toBeNull();
  });

  it("gives the best action while the panel is open", () => {
    const store = storeOnYourTurn();

    store.set(strategyPanelAtom, "open");

    expect(store.get(hintAtom)).toEqual({ type: "double" });
  });

  it("stays while the panel is collapsed", () => {
    const store = storeOnYourTurn();

    store.set(strategyPanelAtom, "collapsed");

    expect(store.get(hintAtom)).toEqual({ type: "double" });
  });

  it("waits for the deal to land", () => {
    const store = storeOnYourTurn({ caughtUp: false });

    store.set(strategyPanelAtom, "open");

    expect(store.get(hintAtom)).toBeNull();
  });
});

describe("chartSpotAtom", () => {
  it("finds the hand you are deciding on", () => {
    expect(storeOnYourTurn().get(chartSpotAtom)).toEqual({
      hand: { kind: "hard", value: 11 },
      upCardValue: 6,
    });
  });

  it("waits for the deal to land", () => {
    const store = storeOnYourTurn({ caughtUp: false });

    expect(store.get(chartSpotAtom)).toBeNull();
  });
});

describe("strategyStatsAtom", () => {
  it("counts a decision as you send it", () => {
    const store = storeOnYourTurn();

    store.set(sendIntentAtom, { type: "double" });

    expect(store.get(strategyStatsAtom)).toEqual({ decisions: 1, best: 1 });
  });
});
