import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { publicView, SEAT_NUMBERS, viewFor } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber, TableView } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import type {
  ConnectionStatus,
  StoppedStatus,
} from "@/connection/TableConnection";
import { CHIP_DENOMINATIONS } from "@/lib/chips";
import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import { chipLabel } from "@/scene/common/hud/ChipFace";
import {
  connectionStatusAtom,
  displayedViewAtom,
  leftSeatAtom,
  lostSeatAtom,
  rejectionAtom,
  roundOpenAtom,
  stoppedStatusAtom,
  tableViewAtom,
  walletAtom,
} from "@/state/blackjackAtoms";
import type { Rejection } from "@/state/blackjackAtoms";
import { accountAtom } from "@/state/accountAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";
import {
  fakeClock,
  LANDED_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";
import { EMPTY_WALLET } from "@/state/testing/wallet";

fakeClock();

const SEAT = 3;
const OTHER_SEAT = 5;
const STATUS_LINES = /<div role="status"[^>]*>(.*?)<\/div>/g;
// Under the default table's 1-credit minimum.
const BROKE_CENTS = 50;
const THOUSAND_CREDITS_CENTS = 100_000;
const BROKE_WALLET = {
  ...EMPTY_WALLET,
  balanceCents: BROKE_CENTS,
  debtCents: THOUSAND_CREDITS_CENTS,
};
const BET_CENTS = 1000;
const SIXTEEN_V_SEVEN: Hand = ["ST", "D7", "H6", "C8"];
const NINETEEN_V_ACE: Hand = ["HT", "DA", "S9", "C8"];
const BLACKJACK_V_ACE: Hand = ["HA", "DA", "SK", "C8"];

/** What the bar's live regions say. */
function statusText(markup: string): string {
  return [...markup.matchAll(STATUS_LINES)].map((match) => match[1]).join("");
}

function bar(store: Store): string {
  return renderToStaticMarkup(
    <Provider store={store}>
      <BottomBar />
    </Provider>,
  );
}

/** What the bar says, its keys included. */
const barText = (store: Store) => bar(store).replaceAll(/<[^>]*>/g, "");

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
    ...EMPTY_WALLET,
    balanceCents,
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
  it("says nothing while there's a box to take", () => {
    expect(
      barWithNoSeat(THOUSAND_CREDITS_CENTS).replaceAll(/<[^>]*>/g, ""),
    ).toBe("");
  });

  it("says nothing when every seat is taken", () => {
    const { store } = unseatedStore(THOUSAND_CREDITS_CENTS, SEAT_NUMBERS);

    expect(barText(store)).toBe("");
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

  it("offers no bet or play", () => {
    expect(barWithNoSeat(THOUSAND_CREDITS_CENTS)).not.toContain("<button");
  });

  it("offers a marker once you're too broke to sit", () => {
    expect(barWithNoSeat(BROKE_CENTS)).toContain("Take marker");
  });

  it("says why the table refused you a seat", () => {
    const bar = barWithNoSeat(THOUSAND_CREDITS_CENTS, {
      id: 1,
      reason: "seatTaken",
      sent: null,
    });

    expect(statusText(bar)).toContain("That seat is taken.");
  });

  it("says you couldn't switch tables", () => {
    const bar = barWithNoSeat(THOUSAND_CREDITS_CENTS, {
      id: 1,
      reason: "switchFailed",
      sent: null,
    });

    expect(statusText(bar)).toContain("You couldn’t switch tables. Try again.");
  });
});

function lostSeatBar(isPhone: boolean): string {
  const { store } = unseatedStore(THOUSAND_CREDITS_CENTS);
  store.set(lostSeatAtom, true);
  store.set(phoneViewportAtom, isPhone);
  return bar(store);
}

/** What the bar says once an idle table lets your seat go, before and after your wallet is reported. */
function releasedBar(balanceCents: number): ReadonlyArray<string> {
  const { store, expire, wait, report } = sharedTable({
    seats: [YOU],
    balanceCents,
  });
  expire();
  wait(LANDED_MS);
  const before = barText(store);
  report(balanceCents);
  wait(LANDED_MS);
  return [before, barText(store)];
}

describe("BottomBar once you've lost your seat", () => {
  const LOST = "You lost your seat for not betting.";

  it.each([
    ["from bar up", false],
    ["on a phone", true],
  ])("says why %s", (_, isPhone) => {
    expect(lostSeatBar(isPhone)).toContain(LOST);
  });

  it("says why from the start with credits left", () => {
    expect(releasedBar(THOUSAND_CREDITS_CENTS)).toEqual([LOST, LOST]);
  });

  it("never says why when you had no chips", () => {
    expect(releasedBar(0)).toEqual(["Getting your credits…", "Take markerM"]);
  });
});

describe("BottomBar's Leave", () => {
  const LEAVE = /<button[^>]*aria-keyshortcuts="L"[^>]*>/;

  it("is there with no bet out", () => {
    expect(LEAVE.exec(barWith(THOUSAND_CREDITS_CENTS))?.[0]).not.toContain(
      'disabled=""',
    );
  });

  it("goes away on your turn", () => {
    expect(barOnYourTurn({ isRoundOpen: true })).not.toMatch(LEAVE);
  });

  it("goes away once your bet is placed", () => {
    expect(barWithBetPlaced()).not.toMatch(LEAVE);
  });
});

/** The bar while you can bet or sit out, once another seat has bet. */
function barWithAnotherBet(): string {
  const { state } = applied(seatedTable([SEAT, OTHER_SEAT]), {
    type: "bet",
    seat: OTHER_SEAT,
    amountCents: BET_CENTS,
  });
  return bar(storeAt(viewFor(state, [SEAT])));
}

describe("BottomBar's Sit out", () => {
  it("has its key while betting is open", () => {
    expect(barWithAnotherBet()).toMatch(
      /<button[^>]*aria-keyshortcuts="O"[^>]*>Sit out</,
    );
  });

  it("shows its key's letter", () => {
    expect(barWithAnotherBet()).toMatch(
      />Sit out<span aria-hidden="true"[^>]*>O<\/span>/,
    );
  });
});

/** The bar with your bet in and another seat still to bet. */
function barWithBetPlaced(): string {
  const { state } = applied(seatedTable([SEAT, OTHER_SEAT]), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  });
  return bar(storeAt(viewFor(state, [SEAT])));
}

/** The bar on a phone with a balance to bet and nothing in the bet yet. */
function phoneStore(view: TableView): Store {
  const store = storeAt(view);
  store.set(phoneViewportAtom, true);
  return store;
}

/** The names of the buttons above a phone's bar and in it, in order. */
function buttonNames(markup: string): ReadonlyArray<string> {
  return [...markup.matchAll(/<button([^>]*)>(.*?)<\/button>/gs)].map(
    ([, attributes = "", content = ""]) =>
      /aria-label="([^"]*)"/.exec(attributes)?.[1] ??
      content.replace(/<span aria-hidden.*/s, "").replaceAll(/<[^>]*>/g, ""),
  );
}

function titleClasses(markup: string, title: string): ReadonlyArray<string> {
  const classes = new RegExp(`<div class="([^"]*)">${title}</div>`).exec(
    markup,
  )?.[1];
  if (classes === undefined) {
    throw new Error(`No title ${title}`);
  }
  return classes.split(/\s+/);
}

/** Whether the title has a plate on the table, or only screen readers get it there. */
function isTitleOnTable(markup: string, title: string): boolean {
  return !titleClasses(markup, title).includes("max-wide:sr-only");
}

describe("BottomBar's title on the table", () => {
  it("is left out on your turn", () => {
    expect(
      isTitleOnTable(barOnYourTurn({ isRoundOpen: true }), "Your move"),
    ).toBe(false);
  });

  it("stays out on your turn while the link is down", () => {
    const markup = barOnYourTurn({ isRoundOpen: true, status: "reconnecting" });

    expect(isTitleOnTable(markup, "Your move")).toBe(false);
  });

  it("says what you're waiting for", () => {
    expect(isTitleOnTable(barWithBetPlaced(), "Waiting for other bets")).toBe(
      true,
    );
  });

  it("says why when the connection stops on your turn", () => {
    const store = yourTurnStore({
      isRoundOpen: true,
      status: "openedElsewhere",
    });
    store.set(stoppedStatusAtom, "openedElsewhere");

    expect(isTitleOnTable(bar(store), "You’re playing in another tab")).toBe(
      true,
    );
  });

  it("is said once, in a phone's bar, when the connection stops", () => {
    const store = yourTurnStore({
      isRoundOpen: true,
      status: "openedElsewhere",
    });
    store.set(stoppedStatusAtom, "openedElsewhere");
    store.set(phoneViewportAtom, true);

    expect(bar(store).match(/You’re playing in another tab/g)).toHaveLength(1);
  });
});

describe("BottomBar's side actions", () => {
  it("put bankruptcy above the bar from bar up", () => {
    const { store } = unseatedStore(BROKE_CENTS);
    store.set(walletAtom, BROKE_WALLET);

    expect(buttonNames(bar(store))).toEqual(["Bankruptcy", "Take marker"]);
  });

  it("put bankruptcy in the bar on a phone, once", () => {
    const { store } = unseatedStore(BROKE_CENTS);
    store.set(walletAtom, BROKE_WALLET);
    store.set(phoneViewportAtom, true);

    expect(buttonNames(bar(store))).toEqual(["Bankruptcy", "Take marker"]);
  });

  it("hold the first place empty for Leave", () => {
    expect(barWith(THOUSAND_CREDITS_CENTS)).toMatch(
      /<div aria-hidden="true" class="[^"]*min-w-side-key-short[^"]*"><\/div><button[^>]*aria-keyshortcuts="L"/,
    );
  });
});

describe("BottomBar with your bet placed", () => {
  it("puts Withdraw before your bet, away from where Bet was", () => {
    expect(barWithBetPlaced()).toMatch(/Withdraw.*Your bet<\/span>10</s);
  });
});

const GUEST = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};

describe("BottomBar when the table has no room", () => {
  it.each([
    ["every seat is taken", SEAT_NUMBERS],
    ["a seat is open", []],
  ])("has only the way to the lobby while %s", (_, taken) => {
    const { store } = unseatedStore(THOUSAND_CREDITS_CENTS, taken);
    store.set(accountAtom, GUEST);

    expect(buttonNames(bar(store))).toEqual(["Lobby"]);
  });

  it("offers only another try when it has all its viewers", () => {
    const store = createStore();
    store.set(accountAtom, GUEST);
    store.set(stoppedStatusAtom, "tableFull");
    store.set(connectionStatusAtom, "tableFull");

    expect(buttonNames(bar(store))).toEqual(["Lobby", "Try again"]);
  });

  it("offers the lobby once when there's no such table", () => {
    const store = createStore();
    store.set(accountAtom, GUEST);
    store.set(stoppedStatusAtom, "tableMissing");
    store.set(connectionStatusAtom, "tableMissing");

    expect(buttonNames(bar(store))).toEqual(["Lobby"]);
  });
});

function barElsewhere(tableId: string): string {
  const { store } = unseatedStore(BROKE_CENTS);
  store.set(accountAtom, GUEST);
  store.set(walletAtom, { ...BROKE_WALLET, tableId });
  return bar(store);
}

describe("BottomBar while another table has your credits", () => {
  it("says which table", () => {
    expect(barElsewhere("ABC234")).toContain(
      "Your credits are at table ABC234.",
    );
  });

  it("offers the way there and the lobby", () => {
    expect(buttonNames(barElsewhere("ABC234"))).toEqual(["Lobby", "Go there"]);
  });
});

/** The labels that are struck through. */
function struckLabels(markup: string): ReadonlyArray<string> {
  return [
    ...markup.matchAll(/<span class="[^"]*line-through[^"]*">(.*?)<\/span>/g),
  ].map(([, label = ""]) => label);
}

describe("BottomBar's actions you can't take", () => {
  it("are struck through on your turn", () => {
    const store = yourTurnStore({ isRoundOpen: true });

    expect(struckLabels(bar(store))).toEqual(["Split"]);
  });

  it("aren't struck through while you wait", () => {
    const store = yourTurnStore({ isRoundOpen: false });

    expect(struckLabels(bar(store))).toEqual([]);
  });
});

describe("BottomBar from bar up", () => {
  it("clears a phone's notch with the side actions and the keys", () => {
    const markup = bar(yourTurnStore({ isRoundOpen: true }));

    expect(
      [...markup.matchAll(/<div class="([^"]*px-safe-[^"]*)"/g)].length,
    ).toBe(2);
  });

  it("shows a key's letter at its label's full contrast", () => {
    const letter = /<span aria-hidden="true" class="([^"]*)">H<\/span>/.exec(
      bar(yourTurnStore({ isRoundOpen: true })),
    )?.[1];

    expect(letter).toBeDefined();
    expect(letter).not.toContain("opacity");
  });

  it("puts Surrender above the bar while it's legal", () => {
    const store = yourTurnStore({ isRoundOpen: true });

    expect(buttonNames(bar(store))).toEqual([
      "Surrender",
      "Hit",
      "Stand",
      "Double",
      "Split",
    ]);
  });
});

describe("BottomBar on a phone", () => {
  it("puts Leave above every chip the table takes", () => {
    const markup = bar(phoneStore(viewFor(seatedTable([SEAT]), [SEAT])));

    expect(buttonNames(markup)).toEqual([
      "Leave",
      ...CHIP_DENOMINATIONS.toReversed().map(
        (credits) => `Add ${chipLabel(credits)}`,
      ),
      "Bet",
    ]);
  });

  it("puts Surrender above the bar while it's legal", () => {
    const store = yourTurnStore({ isRoundOpen: true });
    store.set(phoneViewportAtom, true);

    expect(buttonNames(bar(store))).toEqual([
      "Surrender",
      "Hit",
      "Stand",
      "Double",
      "Split",
    ]);
  });

  it("keeps the main actions in place until the round opens", () => {
    const store = yourTurnStore({ isRoundOpen: false });
    store.set(phoneViewportAtom, true);

    expect(buttonNames(bar(store))).toEqual([
      "Hit",
      "Stand",
      "Double",
      "Split",
    ]);
  });
});

describe("BottomBar while you're broke", () => {
  it.each([
    ["from bar up", false],
    ["on a phone", true],
  ])("has only the keys to say so %s", (_, isPhone) => {
    const { store } = unseatedStore(BROKE_CENTS);
    store.set(phoneViewportAtom, isPhone);

    expect(barText(store)).toBe("Take markerM");
  });

  it("offers a marker", () => {
    expect(barWith(BROKE_CENTS)).toContain("Take marker");
  });

  it("leaves the bet's chips out", () => {
    expect(barWith(BROKE_CENTS)).not.toContain('aria-label="Larger chips"');
  });
});

/** A store on your turn. */
function yourTurnStore({
  isRoundOpen,
  status = "online",
}: {
  isRoundOpen: boolean;
  status?: ConnectionStatus;
}): Store {
  const { state } = applied(seatedTable([SEAT], { shoeTop: SIXTEEN_V_SEVEN }), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  });
  const store = storeAt(viewFor(state, [SEAT]));
  store.set(roundOpenAtom, isRoundOpen);
  store.set(connectionStatusAtom, status);
  return store;
}

function barOnYourTurn(options: Parameters<typeof yourTurnStore>[0]): string {
  return bar(yourTurnStore(options));
}

describe("BottomBar on your turn", () => {
  it("is titled Dealing until the round opens", () => {
    expect(barOnYourTurn({ isRoundOpen: false })).toContain("Dealing");
  });

  it("is titled Your move once the round opens", () => {
    expect(barOnYourTurn({ isRoundOpen: true })).toContain("Your move");
  });
});

/** A store once your bet is in and these cards are dealt. */
function dealtStore(shoeTop: Hand): Store {
  const { state } = applied(seatedTable([SEAT], { shoeTop }), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  });
  return storeAt(viewFor(state, [SEAT]));
}

describe("BottomBar's title for the dealer's ace", () => {
  it.each<[string, Hand, string]>([
    ["insurance", NINETEEN_V_ACE, "Insurance?"],
    ["even money", BLACKJACK_V_ACE, "Even money?"],
  ])("asks about %s", (_, shoeTop, question) => {
    expect(bar(dealtStore(shoeTop))).toContain(`>${question}</div>`);
  });
});

/** Every button in the markup that isn't disabled. */
function liveButtons(markup: string): ReadonlyArray<string> {
  return (markup.match(/<button[^>]*>/g) ?? []).filter(
    (button) => !button.includes('disabled=""'),
  );
}

describe("BottomBar's line along the top", () => {
  it.each<[string, ConnectionStatus, boolean]>([
    ["is yours on your turn", "online", true],
    ["isn't while the link is down", "reconnecting", false],
  ])("%s", (_, status, isYours) => {
    const markup = barOnYourTurn({ isRoundOpen: true, status });

    expect(/class="[^"]*origin-left bg-accent"/.test(markup)).toBe(isYours);
  });
});

describe("BottomBar while the link is down", () => {
  it("turns off every action on your turn", () => {
    const markup = barOnYourTurn({
      isRoundOpen: true,
      status: "reconnecting",
    });

    expect(liveButtons(markup)).toEqual([]);
  });

  it("keeps an insurance offer up, with its price", () => {
    const store = dealtStore(NINETEEN_V_ACE);
    store.set(connectionStatusAtom, "reconnecting");

    expect(bar(store)).toContain("Take 5<");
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
    ["tableMissing", "There’s no table here"],
    ["openedElsewhere", "You’re playing in another tab"],
    ["checkFailed", "We couldn’t let you in"],
    ["unsupportedBrowser", "We couldn’t let you in"],
    ["signedOut", "You’re signed out"],
    ["banned", "You’re banned"],
    ["removed", "You were removed from your seat"],
  ])("explains %s", (stopped, title) => {
    expect(stoppedBar(stopped)).toContain(title);
  });

  it.each<[StoppedStatus, string]>([
    ["tableFull", "Try again"],
    ["tableMissing", "Lobby"],
    ["openedElsewhere", "Play here"],
    ["checkFailed", "Try again"],
    ["unsupportedBrowser", "Try again"],
    ["banned", "Try again"],
    ["removed", "Back to table"],
  ])("offers one button for %s", (stopped, label) => {
    expect(stoppedBar(stopped).match(/<button.*?<\/button>/gs)).toEqual([
      expect.stringContaining(label),
    ]);
  });

  it("blames an ad blocker when Turnstile doesn't pass them", () => {
    expect(stoppedBar("checkFailed")).toContain("ad blocker");
  });

  it("asks for cookies in a browser it can't sign in", () => {
    expect(stoppedBar("unsupportedBrowser")).toContain("Allow cookies");
  });

  it("offers a signed-out player their account or a new guest", () => {
    expect(stoppedBar("signedOut").match(/<button.*?<\/button>/gs)).toEqual([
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

  it("turns a new guest off too while it tries again", () => {
    expect(liveButtons(stoppedBar("signedOut", "connecting"))).toEqual([]);
  });
});

describe("BottomBar while you can bet", () => {
  it("offers no marker", () => {
    expect(barWith(THOUSAND_CREDITS_CENTS)).not.toContain("Take marker");
  });

  it("shows the bet's chips", () => {
    expect(barWith(THOUSAND_CREDITS_CENTS)).toContain(
      'aria-label="Larger chips"',
    );
  });
});

describe("BottomBar's rejection line", () => {
  it("is an empty live region while nothing is refused", () => {
    expect(statusText(barWith(THOUSAND_CREDITS_CENTS))).toBe("");
  });

  it("says why the table refused your action", () => {
    const bar = barWith(THOUSAND_CREDITS_CENTS, {
      id: 1,
      reason: "insufficientBalance",
      sent: null,
    });

    expect(statusText(bar)).toContain("Not enough credits for that.");
  });

  it("takes the title's place in the bar from wide", () => {
    const store = yourTurnStore({ isRoundOpen: true });
    store.set(rejectionAtom, { id: 1, reason: "tooLate", sent: null });

    expect(titleClasses(bar(store), "Your move")).toContain("wide:sr-only");
  });

  it("gives the title its place back once it clears", () => {
    expect(
      titleClasses(barOnYourTurn({ isRoundOpen: true }), "Your move"),
    ).not.toContain("wide:sr-only");
  });

  it("leaves the title its plate under wide", () => {
    const { state } = applied(seatedTable([SEAT, OTHER_SEAT]), {
      type: "bet",
      seat: SEAT,
      amountCents: BET_CENTS,
    });
    const store = storeAt(viewFor(state, [SEAT]));
    store.set(rejectionAtom, { id: 1, reason: "tooLate", sent: null });

    expect(isTitleOnTable(bar(store), "Waiting for other bets")).toBe(true);
  });

  it("has a plate of its own above the side actions under wide", () => {
    const markup = barWith(THOUSAND_CREDITS_CENTS, {
      id: 1,
      reason: "tooLate",
      sent: null,
    });
    const plate = /<div role="status" class="([^"]*)"><span>Too late/.exec(
      markup,
    )?.[1];

    expect(plate?.split(/\s+/)).toEqual(
      expect.arrayContaining(["max-wide:absolute", "max-wide:bottom-full"]),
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
