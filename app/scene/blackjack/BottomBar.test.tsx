import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { publicView, SEAT_NUMBERS, viewFor } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber, TableView } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import type { ConnectionStatus } from "@/connection/TableConnection";
import { BottomBar } from "@/scene/blackjack/BottomBar";
import {
  connectionStatusAtom,
  displayedViewAtom,
  leftSeatAtom,
  rejectionAtom,
  roundOpenAtom,
  sentMessageAtom,
  stoppedStatusAtom,
  tableViewAtom,
  walletAtom,
} from "@/state/blackjackAtoms";
import type { Rejection, StoppedStatus } from "@/state/blackjackAtoms";

const SEAT = 3;
const STATUS_LINE = /<div role="status"[^>]*>(.*?)<\/div>/;
// Under the default table's 1-credit minimum.
const BROKE_CENTS = 50;
const THOUSAND_CREDITS_CENTS = 100_000;
const BET_CENTS = 1000;
const SIXTEEN_V_SEVEN: Hand = ["ST", "D7", "H6", "C8"];
const NINETEEN_V_ACE: Hand = ["HT", "DA", "S9", "C8"];

function bar(store: Store): string {
  return renderToStaticMarkup(
    <Provider store={store}>
      <BottomBar />
    </Provider>,
  );
}

/** A store online at this view, the scene caught up with the table. */
function storeAt(view: TableView): Store {
  const store = createStore();
  store.set(connectionStatusAtom, "online");
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  return store;
}

/** The bar for a seat with this balance. */
function barWith(
  balanceCents: number,
  rejection: Rejection | null = null,
): string {
  const store = storeAt(viewFor(seatedTable([SEAT], { balanceCents }), [SEAT]));
  store.set(rejectionAtom, rejection);
  return bar(store);
}

/** You hold no seat, with this much in your wallet and others in `taken`. */
function unseatedStore(
  balanceCents: number,
  taken: ReadonlyArray<SeatNumber> = [],
) {
  const store = storeAt(viewFor(seatedTable(taken), []));
  store.set(walletAtom, {
    balanceCents,
    debtCents: 0,
    isBankruptToday: false,
  });
  return { store };
}

/** The bar while you hold no seat, with this much in your wallet. */
function barWithNoSeat(
  balanceCents: number,
  rejection: Rejection | null = null,
): string {
  const { store } = unseatedStore(balanceCents);
  store.set(rejectionAtom, rejection);
  return bar(store);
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

  it("says when every seat is taken", () => {
    const { store } = unseatedStore(THOUSAND_CREDITS_CENTS, SEAT_NUMBERS);

    expect(bar(store)).toContain("Every seat is taken");
  });

  it("is titled Watching when every seat is taken", () => {
    const { store } = unseatedStore(THOUSAND_CREDITS_CENTS, SEAT_NUMBERS);

    expect(bar(store)).toContain("Watching");
  });

  it("says to wait while the hand you left plays on", () => {
    const { store } = unseatedStore(THOUSAND_CREDITS_CENTS);
    store.set(leftSeatAtom, SEAT);

    expect(bar(store)).toContain("once your last hand is over");
  });

  it("says to wait for a hand that may be yours after a reload", () => {
    const dealt = [
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      { type: "bet", seat: 5, amountCents: BET_CENTS },
      { type: "leave", seat: 1 },
    ] as const;
    let state = seatedTable([1, 5], { shoeTop: SIXTEEN_V_SEVEN });
    for (const intent of dealt) {
      state = applied(state, intent).state;
    }

    expect(bar(storeAt(viewFor(state, [])))).toContain(
      "once your last hand is over",
    );
  });

  it("says it's getting your credits until your wallet is in", () => {
    expect(bar(storeAt(viewFor(seatedTable([]), [])))).toContain(
      "Getting your credits",
    );
  });

  it("says you're sitting down until the table answers", () => {
    const { store } = unseatedStore(THOUSAND_CREDITS_CENTS);
    store.set(sentMessageAtom, { kind: "sit" });

    expect(bar(store)).toContain("Taking your seat");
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
      sent: null,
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

/** The bar on your turn. */
function barOnYourTurn({
  isRoundOpen,
  status = "online",
}: {
  isRoundOpen: boolean;
  status?: ConnectionStatus;
}): string {
  const { state } = applied(seatedTable([SEAT], { shoeTop: SIXTEEN_V_SEVEN }), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  });
  const store = storeAt(viewFor(state, [SEAT]));
  store.set(roundOpenAtom, isRoundOpen);
  store.set(connectionStatusAtom, status);
  return bar(store);
}

describe("BottomBar on your turn", () => {
  it("is titled Dealing until the round opens", () => {
    expect(barOnYourTurn({ isRoundOpen: false })).toContain("Dealing");
  });

  it("is titled Your move once the round opens", () => {
    expect(barOnYourTurn({ isRoundOpen: true })).toContain("Your move");
  });
});

/** Every button in the markup that isn't disabled. */
function liveButtons(markup: string): ReadonlyArray<string> {
  return (markup.match(/<button[^>]*>/g) ?? []).filter(
    (button) => !button.includes('disabled=""'),
  );
}

describe("BottomBar while the link is down", () => {
  it("turns off every action on your turn", () => {
    const markup = barOnYourTurn({
      isRoundOpen: true,
      status: "reconnecting",
    });

    expect(liveButtons(markup)).toEqual([]);
  });

  it("keeps an insurance offer up", () => {
    const { state } = applied(
      seatedTable([SEAT], { shoeTop: NINETEEN_V_ACE }),
      { type: "bet", seat: SEAT, amountCents: BET_CENTS },
    );
    const store = storeAt(viewFor(state, [SEAT]));
    store.set(connectionStatusAtom, "reconnecting");

    expect(bar(store)).toContain("Insurance?");
  });

  it("turns the marker off", () => {
    const { store } = unseatedStore(BROKE_CENTS);
    store.set(connectionStatusAtom, "reconnecting");

    expect(liveButtons(bar(store))).toEqual([]);
  });
});

/** The bar once the connection has stopped, before the table ever sent a view. */
function stoppedBar(
  stopped: StoppedStatus,
  status: ConnectionStatus = stopped,
): string {
  const store = createStore();
  store.set(stoppedStatusAtom, stopped);
  store.set(connectionStatusAtom, status);
  return bar(store);
}

describe("BottomBar once the connection has stopped", () => {
  it.each<[StoppedStatus, string]>([
    ["tableFull", "The table is full"],
    ["openedElsewhere", "You’re playing in another tab"],
    ["signInFailed", "We couldn’t let you in"],
    ["signedOut", "You’re signed out"],
  ])("explains %s", (stopped, title) => {
    expect(stoppedBar(stopped)).toContain(title);
  });

  it.each<[StoppedStatus, string]>([
    ["tableFull", "Try again"],
    ["openedElsewhere", "Play here"],
    ["signInFailed", "Try again"],
  ])("offers one button for %s", (stopped, label) => {
    expect(stoppedBar(stopped).match(/<button.*?<\/button>/g)).toEqual([
      expect.stringContaining(label),
    ]);
  });

  it("offers a signed-out player their account or a new guest", () => {
    expect(stoppedBar("signedOut").match(/<button.*?<\/button>/g)).toEqual([
      expect.stringContaining("Play as a guest"),
      expect.stringContaining("Sign in"),
    ]);
  });

  it("takes the place of your seat's controls", () => {
    const store = storeAt(viewFor(seatedTable([SEAT]), [SEAT]));
    store.set(stoppedStatusAtom, "openedElsewhere");
    store.set(connectionStatusAtom, "openedElsewhere");

    expect(bar(store).match(/<button/g)).toHaveLength(1);
  });

  it("turns its button off while it tries again", () => {
    expect(liveButtons(stoppedBar("tableFull", "connecting"))).toEqual([]);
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
      sent: null,
    });

    expect(STATUS_LINE.exec(bar)?.[1]).toContain(
      "Not enough credits for that.",
    );
  });

  it("keeps the bet's controls", () => {
    const bar = barWith(THOUSAND_CREDITS_CENTS, {
      id: 1,
      reason: "wrongPhase",
      sent: null,
    });

    expect(bar).toContain('aria-label="Larger chips"');
  });
});
