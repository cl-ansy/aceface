import { createStore } from "jotai";
import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { displayedViewAtom, tableViewAtom } from "@/state/blackjackAtoms";
import { chartSpotAtom, hintAtom, hintsOnAtom } from "@/state/strategyAtoms";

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
  it("is off until you turn hints on", () => {
    expect(storeOnYourTurn().get(hintAtom)).toBeNull();
  });

  it("gives the best action once hints are on", () => {
    const store = storeOnYourTurn();

    store.set(hintsOnAtom, true);

    expect(store.get(hintAtom)).toEqual({ type: "double" });
  });

  it("waits for the deal to land", () => {
    const store = storeOnYourTurn({ caughtUp: false });

    store.set(hintsOnAtom, true);

    expect(store.get(hintAtom)).toBeNull();
  });
});

describe("chartSpotAtom", () => {
  it("finds your hand with hints off", () => {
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
