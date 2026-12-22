import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { BottomBar } from "@/scene/blackjack/BottomBar";
import {
  displayedViewAtom,
  rejectionAtom,
  roundOpenAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import type { Rejection } from "@/state/blackjackAtoms";

const SEAT = 3;
// Under the default table's 1-credit minimum.
const BROKE_CENTS = 50;
const THOUSAND_CREDITS_CENTS = 100_000;
const BET_CENTS = 1000;
const SIXTEEN_V_SEVEN: Hand = ["ST", "D7", "H6", "C8"];

/** The bar for a seat with this balance, the scene caught up with the table. */
function barWith(
  balanceCents: number,
  rejection: Rejection | null = null,
): string {
  const view = viewFor(seatedTable([SEAT], { balanceCents }), [SEAT]);
  const store = createStore();
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  store.set(rejectionAtom, rejection);
  return renderToStaticMarkup(
    <Provider store={store}>
      <BottomBar />
    </Provider>,
  );
}

describe("BottomBar while you're broke", () => {
  it("is titled Out of chips", () => {
    expect(barWith(BROKE_CENTS)).toContain("Out of chips");
  });

  it("offers a marker", () => {
    expect(barWith(BROKE_CENTS)).toContain("Take a marker");
  });

  it("leaves the bet's chips out", () => {
    expect(barWith(BROKE_CENTS)).not.toContain('aria-label="Larger chips"');
  });
});

/** The bar on your turn, the scene caught up with the table. */
function barOnYourTurn({ isRoundOpen }: { isRoundOpen: boolean }): string {
  const { state } = applied(seatedTable([SEAT], { shoeTop: SIXTEEN_V_SEVEN }), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  });
  const view = viewFor(state, [SEAT]);
  const store = createStore();
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  store.set(roundOpenAtom, isRoundOpen);
  return renderToStaticMarkup(
    <Provider store={store}>
      <BottomBar />
    </Provider>,
  );
}

describe("BottomBar on your turn", () => {
  it("is titled Dealing until the round opens", () => {
    expect(barOnYourTurn({ isRoundOpen: false })).toContain("Dealing");
  });

  it("is titled Your move once the round opens", () => {
    expect(barOnYourTurn({ isRoundOpen: true })).toContain("Your move");
  });
});

describe("BottomBar while you can bet", () => {
  it("offers no marker", () => {
    expect(barWith(THOUSAND_CREDITS_CENTS)).not.toContain("Take a marker");
  });

  it("shows the bet's chips", () => {
    expect(barWith(THOUSAND_CREDITS_CENTS)).toContain(
      'aria-label="Larger chips"',
    );
  });
});

describe("BottomBar's rejection line", () => {
  const STATUS_LINE = /<div role="status"[^>]*>(.*?)<\/div>/;

  it("is an empty live region while nothing is refused", () => {
    expect(STATUS_LINE.exec(barWith(THOUSAND_CREDITS_CENTS))?.[1]).toBe("");
  });

  it("says why the table refused your action", () => {
    const bar = barWith(THOUSAND_CREDITS_CENTS, {
      id: 1,
      reason: "insufficientBalance",
    });

    expect(STATUS_LINE.exec(bar)?.[1]).toContain(
      "Not enough credits for that.",
    );
  });

  it("keeps the bet's controls", () => {
    const bar = barWith(THOUSAND_CREDITS_CENTS, {
      id: 1,
      reason: "wrongPhase",
    });

    expect(bar).toContain('aria-label="Larger chips"');
  });
});
