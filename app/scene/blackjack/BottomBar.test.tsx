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
  walletAtom,
} from "@/state/blackjackAtoms";
import type { Rejection } from "@/state/blackjackAtoms";

const SEAT = 3;
const STATUS_LINE = /<div role="status"[^>]*>(.*?)<\/div>/;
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

/** The bar while you hold no seat, with this much in your wallet. */
function barWithNoSeat(
  balanceCents: number,
  rejection: Rejection | null = null,
): string {
  const view = viewFor(seatedTable([]), []);
  const store = createStore();
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  store.set(walletAtom, {
    balanceCents,
    debtCents: 0,
    isBankruptToday: false,
  });
  store.set(rejectionAtom, rejection);
  return renderToStaticMarkup(
    <Provider store={store}>
      <BottomBar />
    </Provider>,
  );
}

describe("BottomBar while you hold no seat", () => {
  it("is titled Take a seat", () => {
    expect(barWithNoSeat(THOUSAND_CREDITS_CENTS)).toContain("Take a seat");
  });

  it("says to pick a box while there's one to take", () => {
    expect(barWithNoSeat(THOUSAND_CREDITS_CENTS)).toContain(
      "Sit in any empty box",
    );
  });

  it("doesn't say to pick a box until the scene catches up", () => {
    const view = viewFor(seatedTable([]), []);
    const store = createStore();
    store.set(tableViewAtom, { ...view, seq: view.seq + 1 });
    store.set(displayedViewAtom, publicView(view));
    store.set(walletAtom, {
      balanceCents: THOUSAND_CREDITS_CENTS,
      debtCents: 0,
      isBankruptToday: false,
    });

    const bar = renderToStaticMarkup(
      <Provider store={store}>
        <BottomBar />
      </Provider>,
    );

    expect(bar).toContain("once the table has settled");
  });

  it("offers no bet or play", () => {
    expect(barWithNoSeat(THOUSAND_CREDITS_CENTS)).not.toContain("<button");
  });

  it("offers a marker once you're too broke to sit", () => {
    expect(barWithNoSeat(BROKE_CENTS)).toContain("Take a marker");
  });

  it("says why the table refused you a seat", () => {
    const bar = barWithNoSeat(THOUSAND_CREDITS_CENTS, {
      id: 1,
      reason: "seatTaken",
    });

    expect(STATUS_LINE.exec(bar)?.[1]).toContain("That seat is taken.");
  });
});

describe("BottomBar's Leave", () => {
  const LEAVE = /<button[^>]*aria-keyshortcuts="L"[^>]*>/;

  it("is there while you're seated", () => {
    expect(LEAVE.exec(barWith(THOUSAND_CREDITS_CENTS))?.[0]).not.toContain(
      'disabled=""',
    );
  });

  it("is there on your turn", () => {
    const bar = barOnYourTurn({ isRoundOpen: true });

    expect(LEAVE.exec(bar)?.[0]).not.toContain('disabled=""');
  });

  it("waits for the deal", () => {
    const bar = barOnYourTurn({ isRoundOpen: false });

    expect(LEAVE.exec(bar)?.[0]).toContain('disabled=""');
  });
});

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
