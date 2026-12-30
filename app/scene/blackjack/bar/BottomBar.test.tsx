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
  sentMessageAtom,
  stoppedStatusAtom,
  tableViewAtom,
  walletAtom,
} from "@/state/blackjackAtoms";
import type { Rejection } from "@/state/blackjackAtoms";
import { accountAtom } from "@/state/accountAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";

const SEAT = 3;
const OTHER_SEAT = 5;
const STATUS_LINES = /<div role="status"[^>]*>(.*?)<\/div>/g;
// Under the default table's 1-credit minimum.
const BROKE_CENTS = 50;
const THOUSAND_CREDITS_CENTS = 100_000;
const BROKE_WALLET = {
  balanceCents: BROKE_CENTS,
  debtCents: THOUSAND_CREDITS_CENTS,
  isBankruptToday: false,
  tableId: null,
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
    tableId: null,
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
  store.set(lostSeatAtom, { balanceCents: THOUSAND_CREDITS_CENTS });
  store.set(phoneViewportAtom, isPhone);
  return bar(store);
}

describe("BottomBar once you've lost your seat", () => {
  const LOST = "You lost your seat for not betting.";
  const HOW_TO_SIT = "Sit in any empty box";

  it("says why in place of how to sit from bar up", () => {
    const markup = lostSeatBar(false);

    expect([markup.includes(LOST), markup.includes(HOW_TO_SIT)]).toEqual([
      true,
      false,
    ]);
  });

  it("says why over how to sit on a phone", () => {
    expect(lostSeatBar(true)).toMatch(
      new RegExp(`${LOST}.*${HOW_TO_SIT}`, "s"),
    );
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

  it("leaves it to a phone's bar when the connection stops", () => {
    const store = yourTurnStore({
      isRoundOpen: true,
      status: "openedElsewhere",
    });
    store.set(stoppedStatusAtom, "openedElsewhere");
    store.set(phoneViewportAtom, true);

    expect(isTitleOnTable(bar(store), "You’re playing in another tab")).toBe(
      false,
    );
  });
});

describe("BottomBar's side actions", () => {
  it("put bankruptcy above the bar from bar up", () => {
    const { store } = unseatedStore(BROKE_CENTS);
    store.set(walletAtom, BROKE_WALLET);

    expect(buttonNames(bar(store))).toEqual(["Bankruptcy", "Take a marker"]);
  });

  it("put bankruptcy in the bar on a phone, once", () => {
    const { store } = unseatedStore(BROKE_CENTS);
    store.set(walletAtom, BROKE_WALLET);
    store.set(phoneViewportAtom, true);

    expect(buttonNames(bar(store))).toEqual(["Bankruptcy", "Take a marker"]);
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

function fullSeatsStore(): Store {
  const { store } = unseatedStore(THOUSAND_CREDITS_CENTS, SEAT_NUMBERS);
  store.set(accountAtom, GUEST);
  return store;
}

describe("BottomBar when the table has no room", () => {
  it("offers other tables when every seat is taken", () => {
    expect(buttonNames(bar(fullSeatsStore()))).toEqual([
      "Find a lobby",
      "Back to lobby",
    ]);
  });

  it("offers them in a phone's bar, once", () => {
    const store = fullSeatsStore();
    store.set(phoneViewportAtom, true);

    expect(buttonNames(bar(store))).toEqual(["Find a lobby", "Back to lobby"]);
  });

  it("makes the lobby the main key when every seat is taken", () => {
    expect(bar(fullSeatsStore())).toMatch(
      /<button[^>]*class="[^"]*bg-key-main [^"]*"[^>]*>Back to lobby</,
    );
  });

  it("offers none with no account", () => {
    const { store } = unseatedStore(THOUSAND_CREDITS_CENTS, SEAT_NUMBERS);

    expect(buttonNames(bar(store))).toEqual([]);
  });

  it("offers only the way back while a seat is open", () => {
    const { store } = unseatedStore(THOUSAND_CREDITS_CENTS);
    store.set(accountAtom, GUEST);

    expect(buttonNames(bar(store))).toEqual(["Back to lobby"]);
  });

  it("offers the way back in a phone's bar while a seat is open, once", () => {
    const { store } = unseatedStore(THOUSAND_CREDITS_CENTS);
    store.set(accountAtom, GUEST);
    store.set(phoneViewportAtom, true);

    expect(buttonNames(bar(store))).toEqual(["Back to lobby"]);
  });

  it("offers them beside another try when it has all its viewers", () => {
    const store = createStore();
    store.set(accountAtom, GUEST);
    store.set(stoppedStatusAtom, "tableFull");
    store.set(connectionStatusAtom, "tableFull");

    expect(buttonNames(bar(store))).toEqual([
      "Find a lobby",
      "Lobby",
      "Try again",
    ]);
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

  it("offers the way there and the way back", () => {
    expect(buttonNames(barElsewhere("ABC234"))).toEqual([
      "Back to lobby",
      "Go there",
    ]);
  });

  it("is titled Watching", () => {
    expect(barElsewhere("ABC234")).toContain("Watching");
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
  ])("explains %s", (stopped, title) => {
    expect(stoppedBar(stopped)).toContain(title);
  });

  it.each<[StoppedStatus, string]>([
    ["tableFull", "Try again"],
    ["tableMissing", "Lobby"],
    ["openedElsewhere", "Play here"],
    ["checkFailed", "Try again"],
    ["unsupportedBrowser", "Try again"],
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
