import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { BottomBar } from "@/scene/blackjack/BottomBar";
import {
  displayedViewAtom,
  rejectionAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import type { Rejection } from "@/state/blackjackAtoms";

const SEAT = 3;
// Under the default table's 1-credit minimum.
const BROKE_CENTS = 50;
const THOUSAND_CREDITS_CENTS = 100_000;

/** The bar for a seat with this balance, the scene caught up with the table. */
function barWith(
  balanceCents: number,
  rejection: Rejection | null = null,
): string {
  const view = viewFor(seatedTable([SEAT], { balanceCents }), SEAT);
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
