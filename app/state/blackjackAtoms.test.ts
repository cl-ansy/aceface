import { createStore } from "jotai";
import type { Atom, Store } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MARKER_CENTS,
  NO_SEAT_STATS,
  NO_TABLE_STATS,
  publicView,
  viewFor,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";
import type {
  Hand,
  RoundSummary,
  SeatNumber,
  TableIntent,
  ClientEvent,
  TableView,
} from "@aceface/engine/blackjack";

import {
  createLocalTable,
  LOCAL_SEAT,
  STARTING_BALANCE_CENTS,
} from "@/connection/LocalTable";
import type {
  SeatNames,
  TableConnection,
  TableListener,
} from "@/connection/TableConnection";
import { keptChips } from "@/scene/blackjack/betChips";
import { heldChipWindow } from "@/scene/blackjack/chipWindow";
import type { BetChips } from "@/scene/blackjack/betChips";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { DisplayedListener } from "@/scene/blackjack/timeline/timeline";
import {
  announcementAtom,
  balanceCentsAtom,
  bindTableConnection,
  canBetAtom,
  canTakeMarkerAtom,
  dealerCardsAtom,
  debtCentsAtom,
  hasBetOutAtom,
  displayedViewAtom,
  latestBalanceCentsAtom,
  legalActionsAtom,
  openSeatsAtom,
  placingBetAtom,
  REJECTION_MS,
  rejectionAtom,
  seatNamesAtom,
  seatStatsAtom,
  sendIntentAtom,
  sitAtom,
  tableStatsAtom,
  takeMarkerAtom,
  tableViewAtom,
  timelineAtom,
  youAtom,
  yourSeatAtom,
} from "@/state/blackjackAtoms";

const BET_CENTS = 1000;
const OTHER_SEAT = 5;
// You get 10-6 against the dealer's 7 up: no natural, so the round waits on you.
const DEALING_SHOE: Hand = ["ST", "D7", "H6", "C8"];

/** Puts `top` first, then the rest of the cards in the order given. */
function stackedShuffle(top: Hand): (cards: Hand) => Hand {
  return (cards) => {
    const rest = [...cards];
    for (const card of top) {
      rest.splice(rest.indexOf(card), 1);
    }
    return [...top, ...rest];
  };
}

// Seat 3 hit 5-6 to 13 and lost to the dealer's 20.
const LAST_ROUND: RoundSummary = {
  dealer: ["S9", "C7", "D4"],
  hands: [
    {
      seat: 3,
      hand: 0,
      cards: ["H5", "D6", "H2"],
      betCents: 1000,
      doubled: false,
      natural: false,
      result: "lose",
      netCents: -1000,
    },
  ],
  insurance: [],
  departedSeats: [],
};

async function firstSnapshot(): Promise<TableView | null> {
  let view: TableView | null = null;
  createLocalTable().subscribe((message) => {
    if (message.kind === "snapshot") {
      view = message.view;
    }
  });
  await Promise.resolve();
  return view;
}

function quietTimeline() {
  return createTimeline({ onWake: () => undefined });
}

async function boundStore() {
  const store = createStore();
  bindTableConnection(store, createLocalTable(), quietTimeline());
  await Promise.resolve();
  return store;
}

function stubConnection(): TableConnection {
  return {
    hasTimeLimits: true,
    sit: vi.fn(),
    send: vi.fn(),
    subscribe: () => () => undefined,
    takeMarker: vi.fn(() => Promise.resolve(true)),
    subscribeWallet: () => () => undefined,
    subscribeNames: () => () => undefined,
    repayDebt: () => Promise.resolve(false),
    declareBankruptcy: () => Promise.resolve(false),
    subscribeStatus(listener) {
      listener("online");
      return () => undefined;
    },
    reconnect: vi.fn(),
    close: vi.fn(),
  };
}

describe("bindTableConnection", () => {
  it("writes the snapshot view into the store", async () => {
    const store = await boundStore();

    expect(store.get(tableViewAtom)).toEqual(await firstSnapshot());
  });

  it("forwards intents from sendIntentAtom to the connection for your seat", async () => {
    const store = createStore();
    const connection = stubConnection();
    bindTableConnection(store, connection, quietTimeline());
    store.set(tableViewAtom, await firstSnapshot());

    store.set(sendIntentAtom, { type: "hit" });

    expect(connection.send).toHaveBeenCalledWith(LOCAL_SEAT, { type: "hit" });
  });

  it("sends no intent while you hold no seat", async () => {
    const store = createStore();
    const connection = stubConnection();
    bindTableConnection(store, connection, quietTimeline());
    const view = await firstSnapshot();
    store.set(tableViewAtom, view && { ...view, you: null });

    store.set(sendIntentAtom, { type: "hit" });

    expect(connection.send).not.toHaveBeenCalled();
  });

  it("forwards sitAtom to the connection", () => {
    const store = createStore();
    const connection = stubConnection();
    bindTableConnection(store, connection, quietTimeline());

    store.set(sitAtom, OTHER_SEAT);

    expect(connection.sit).toHaveBeenCalledWith(OTHER_SEAT);
  });

  it("forwards takeMarkerAtom to the connection", () => {
    const store = createStore();
    const connection = stubConnection();
    bindTableConnection(store, connection, quietTimeline());

    store.set(takeMarkerAtom);

    expect(connection.takeMarker).toHaveBeenCalled();
  });

  it("writes the connection's debt into the store", async () => {
    const store = await boundStore();

    expect(store.get(debtCentsAtom)).toBe(0);
  });

  it("hands the snapshot to the timeline", async () => {
    const timeline = quietTimeline();
    bindTableConnection(createStore(), createLocalTable(), timeline);
    await Promise.resolve();

    const view = await firstSnapshot();
    expect(timeline.displayed()).toEqual(view && publicView(view));
  });

  it("makes the timeline available to the scene", () => {
    const store = createStore();
    const timeline = quietTimeline();

    bindTableConnection(store, createLocalTable(), timeline);

    expect(store.get(timelineAtom)).toBe(timeline);
  });
});

describe("seatNamesAtom", () => {
  const NAMES: SeatNames = new Map([
    [LOCAL_SEAT, "ada lovelace"],
    [OTHER_SEAT, "Guest 4821"],
  ]);

  /** A bound store whose table has sent both names, and the table's own say. */
  function namedTable() {
    const store = createStore();
    const listeners: Array<TableListener> = [];
    const unbind = bindTableConnection(
      store,
      {
        ...stubConnection(),
        subscribe(listener) {
          listeners.push(listener);
          return () => undefined;
        },
        subscribeNames(listener) {
          listener(NAMES);
          return () => undefined;
        },
      },
      quietTimeline(),
    );
    const seat = (seats: ReadonlyArray<SeatNumber>) =>
      listeners[0]?.({
        kind: "update",
        view: viewFor(seatedTable(seats), []),
        events: [],
      });
    const reconnect = (seats: ReadonlyArray<SeatNumber>) =>
      listeners[0]?.({
        kind: "snapshot",
        view: viewFor(seatedTable(seats), []),
      });
    return { store, unbind, seat, reconnect };
  }

  it("holds the names the table sent", () => {
    const { store } = namedTable();

    expect(store.get(seatNamesAtom)).toEqual(NAMES);
  });

  it("drops the name of a seat that empties", () => {
    const { store, seat } = namedTable();

    seat([LOCAL_SEAT]);

    expect([...store.get(seatNamesAtom).keys()]).toEqual([LOCAL_SEAT]);
  });

  it("drops every name on a reconnect, as a seat can have changed hands", () => {
    const { store, reconnect } = namedTable();

    reconnect([LOCAL_SEAT, OTHER_SEAT]);

    expect(store.get(seatNamesAtom).size).toBe(0);
  });

  it("goes with the connection it came from", () => {
    const { store, unbind } = namedTable();

    unbind();

    expect(store.get(seatNamesAtom).size).toBe(0);
  });
});

/** A bound store whose table has refused a stand, as no round is on. */
async function refusedStand() {
  const store = createStore();
  const timeline = quietTimeline();
  const receive = vi.spyOn(timeline, "receive");
  const unbind = bindTableConnection(store, createLocalTable(), timeline);
  await Promise.resolve();
  const viewBefore = store.get(tableViewAtom);
  receive.mockClear();
  const stand = async () => {
    store.set(sendIntentAtom, { type: "stand" });
    await Promise.resolve();
  };
  await stand();
  return { store, receive, unbind, viewBefore, stand };
}

describe("rejectionAtom", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("holds the reason the table gave", async () => {
    const { store } = await refusedStand();

    expect(store.get(rejectionAtom)?.reason).toBe("wrongPhase");
  });

  it("clears after a few seconds", async () => {
    const { store } = await refusedStand();

    vi.advanceTimersByTime(REJECTION_MS);

    expect(store.get(rejectionAtom)).toBeNull();
  });

  it("gives a repeated reason its own id", async () => {
    const { store, stand } = await refusedStand();
    const first = store.get(rejectionAtom);

    await stand();

    expect(store.get(rejectionAtom)?.id).not.toBe(first?.id);
  });

  it("stays its full time after a second refusal", async () => {
    const { store, stand } = await refusedStand();
    vi.advanceTimersByTime(REJECTION_MS - 1);

    await stand();
    vi.advanceTimersByTime(REJECTION_MS - 1);

    expect(store.get(rejectionAtom)).not.toBeNull();
  });

  it("clears as soon as you act again", async () => {
    const { store } = await refusedStand();

    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    expect(store.get(rejectionAtom)).toBeNull();
  });

  it("stays through an update you didn't cause", async () => {
    const view = await firstSnapshot();
    if (view === null) {
      throw new Error("The table sent no snapshot");
    }
    const store = createStore();
    const listeners: Array<TableListener> = [];
    const connection: TableConnection = {
      ...stubConnection(),
      subscribe(listener) {
        listeners.push(listener);
        return () => undefined;
      },
    };
    bindTableConnection(store, connection, quietTimeline());
    listeners[0]?.({ kind: "rejected", reason: "notYourTurn" });

    listeners[0]?.({ kind: "update", view, events: [] });

    expect(store.get(rejectionAtom)?.reason).toBe("notYourTurn");
  });

  it("goes with the connection it came from", async () => {
    const { store, unbind } = await refusedStand();

    unbind();

    expect(store.get(rejectionAtom)).toBeNull();
  });

  it("never reaches the timeline", async () => {
    const { receive } = await refusedStand();

    expect(receive).not.toHaveBeenCalled();
  });

  it("leaves the table's view as it was", async () => {
    const { store, viewBefore } = await refusedStand();

    expect(store.get(tableViewAtom)).toBe(viewBefore);
  });
});

describe("yourSeatAtom", () => {
  it("is undefined before the table's first view", () => {
    const store = createStore();

    expect(store.get(yourSeatAtom)).toBeUndefined();
  });

  it("gives your seat from a snapshot", async () => {
    const store = await boundStore();

    expect(store.get(yourSeatAtom)).toBe(LOCAL_SEAT);
  });

  it("is null for a spectator's view", async () => {
    const store = createStore();
    const view = await firstSnapshot();

    store.set(tableViewAtom, view && { ...view, you: null });

    expect(store.get(yourSeatAtom)).toBeNull();
  });
});

describe("the derived atoms", () => {
  const derived: ReadonlyArray<[string, Atom<unknown>]> = [
    ["dealerCardsAtom", dealerCardsAtom],
    ["youAtom", youAtom],
    ["legalActionsAtom", legalActionsAtom],
    ["balanceCentsAtom", balanceCentsAtom],
  ];

  it.each(derived)("%s is null before the snapshot", (_, derivedAtom) => {
    const store = createStore();

    expect(store.get(derivedAtom)).toBeNull();
  });

  it("keeps the dealer's empty cards across updates", async () => {
    const store = createStore();
    const view = await firstSnapshot();
    store.set(displayedViewAtom, view);
    const before = store.get(dealerCardsAtom);

    store.set(displayedViewAtom, view && { ...view });

    expect(store.get(dealerCardsAtom)).toBe(before);
  });

  it("keeps the last round's dealer cards after the round ends", async () => {
    const store = createStore();
    const view = await firstSnapshot();

    store.set(displayedViewAtom, view && { ...view, lastRound: LAST_ROUND });

    expect(store.get(dealerCardsAtom)).toEqual(["S9", "C7", "D4"]);
  });

  it("reads the balance from your seat", async () => {
    const store = await boundStore();

    expect(store.get(balanceCentsAtom)).toBe(STARTING_BALANCE_CENTS);
  });

  it("reads the legal actions from you", async () => {
    const store = await boundStore();

    expect(store.get(legalActionsAtom)).toEqual(["leave"]);
  });
});

const LATER_MS = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

// Your first hand loses 10 credits. Two split hands can both say this.
const LOST_HAND: ClientEvent = {
  type: "handSettled",
  seq: 2,
  seat: 3,
  hand: 0,
  result: "lose",
  netCents: -1000,
  creditCents: 0,
  balanceCents: STARTING_BALANCE_CENTS - BET_CENTS,
};

async function dealing() {
  const store = createStore();
  const table = createLocalTable({ shuffle: stackedShuffle(DEALING_SHOE) });
  const timeline = quietTimeline();
  bindTableConnection(store, table, timeline);
  await Promise.resolve();
  store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
  await Promise.resolve();
  await Promise.resolve();
  return { store, timeline };
}

/** Binds a fresh connection to `store` and has its timeline land LOST_HAND. */
async function announceLoss(store: Store) {
  const display: { listener?: DisplayedListener } = {};
  const unbind = bindTableConnection(store, createLocalTable(), {
    ...quietTimeline(),
    subscribe(listener) {
      display.listener = listener;
      return () => undefined;
    },
  });
  await Promise.resolve();
  const latest = store.get(tableViewAtom);
  if (latest === null) {
    throw new Error("The table sent no snapshot");
  }
  const view = publicView(latest);
  display.listener?.(view, [{ event: LOST_HAND, view }]);
  return { unbind };
}

describe("while the scene is behind the table", () => {
  it("offers no actions until the deal has landed", async () => {
    const { store } = await dealing();

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("offers no bet until the deal has landed", async () => {
    const { store } = await dealing();

    expect(store.get(canBetAtom)).toBe(false);
  });

  it("offers the bet once the scene shows the latest view", async () => {
    const store = await boundStore();

    expect(store.get(canBetAtom)).toBe(true);
  });

  it("offers the latest view's actions, all but leaving, once the deal has landed", async () => {
    const { store, timeline } = await dealing();
    vi.advanceTimersByTime(LATER_MS);

    timeline.advance(performance.now() + LATER_MS);

    expect(store.get(legalActionsAtom)).toEqual([
      "hit",
      "stand",
      "double",
      "surrender",
    ]);
  });

  it("shows the balance from before the bet until the bet lands", async () => {
    const { store } = await dealing();

    expect(store.get(balanceCentsAtom)).toBe(STARTING_BALANCE_CENTS);
  });

  it("says nothing until the deal lands", async () => {
    const { store } = await dealing();

    expect(store.get(announcementAtom)).toBeNull();
  });

  it("announces the deal once it lands", async () => {
    const { store, timeline } = await dealing();

    timeline.advance(performance.now() + LATER_MS);

    expect(store.get(announcementAtom)?.text).toBe(
      "You're dealt the ten of spades. 10. The dealer shows the seven of diamonds. You're dealt the six of hearts. 16. Your turn.",
    );
  });

  it("reads out a line again when the next one says the same", async () => {
    const store = createStore();
    const display: { listener?: DisplayedListener } = {};
    bindTableConnection(store, createLocalTable(), {
      ...quietTimeline(),
      subscribe(listener) {
        display.listener = listener;
        return () => undefined;
      },
    });
    await Promise.resolve();
    const latest = store.get(tableViewAtom);
    if (latest === null) {
      throw new Error("The table sent no snapshot");
    }
    const view = publicView(latest);
    display.listener?.(view, [{ event: LOST_HAND, view }]);
    const first = store.get(announcementAtom);

    display.listener?.(view, [{ event: LOST_HAND, view }]);

    expect(store.get(announcementAtom)).not.toEqual(first);
  });

  it("reads out a line again after the connection is bound anew", async () => {
    const store = createStore();
    const { unbind } = await announceLoss(store);
    const first = store.get(announcementAtom);
    unbind();

    await announceLoss(store);

    expect(store.get(announcementAtom)).not.toEqual(first);
  });

  it("keeps the latest balance for the bet limit", async () => {
    const { store } = await dealing();

    expect(store.get(latestBalanceCentsAtom)).toBe(
      STARTING_BALANCE_CENTS - BET_CENTS,
    );
  });
});

const EARLY_MS = 5;

/** Your turn dealt and shown at once, with `waitMs` until the round opens. */
async function waiting(store = createStore()) {
  const table = createLocalTable({ shuffle: stackedShuffle(DEALING_SHOE) });
  const timeline = quietTimeline();
  timeline.setInstant("reducedMotion", true, performance.now());
  const unbind = bindTableConnection(store, table, timeline);
  await Promise.resolve();
  store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
  await Promise.resolve();
  const view = store.get(tableViewAtom);
  const opensAt = view?.round?.opensAt;
  if (!view || typeof opensAt !== "number") {
    throw new Error("The bet dealt no round");
  }
  return { store, unbind, view, waitMs: opensAt - Date.now() };
}

/** Binds `store` to a connection that sends only the snapshots it's given. */
function snapshotConnection(store: Store) {
  const listeners = new Set<TableListener>();
  bindTableConnection(
    store,
    {
      ...stubConnection(),
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    quietTimeline(),
  );
  return {
    send(view: TableView) {
      for (const listener of listeners) {
        listener({ kind: "snapshot", view });
      }
    },
  };
}

describe("while the scene is ahead of the round's opening", () => {
  it("offers no actions once the deal has landed", async () => {
    const { store, timeline } = await dealing();

    timeline.setInstant("reducedMotion", true, performance.now());

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("offers the actions when the round opens, with no message", async () => {
    const { store, timeline } = await dealing();
    timeline.setInstant("reducedMotion", true, performance.now());

    vi.advanceTimersByTime(LATER_MS);

    expect(store.get(legalActionsAtom)).toContain("stand");
  });

  it("keeps waiting when the timer fires before the round opens", async () => {
    const { store, waitMs } = await waiting();
    vi.setSystemTime(Date.now() - EARLY_MS);

    vi.advanceTimersByTime(waitMs);

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("offers the actions once an early timer has waited out the rest", async () => {
    const { store, waitMs } = await waiting();
    vi.setSystemTime(Date.now() - EARLY_MS);

    vi.advanceTimersByTime(waitMs + EARLY_MS);

    expect(store.get(legalActionsAtom)).toContain("stand");
  });

  it("keeps an unbound connection's timer from opening the next one's round", async () => {
    const { store, unbind, waitMs } = await waiting();
    vi.advanceTimersByTime(waitMs / 2);
    unbind();
    await waiting(store);

    vi.advanceTimersByTime(waitMs / 2);

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("still waits after a snapshot that arrives before the round opens", async () => {
    const { store, unbind, view, waitMs } = await waiting();
    unbind();
    const { send } = snapshotConnection(store);
    send(view);
    vi.advanceTimersByTime(waitMs / 2);

    send(view);

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("opens on time after a snapshot that arrives before then", async () => {
    const { store, unbind, view, waitMs } = await waiting();
    unbind();
    const { send } = snapshotConnection(store);
    send(view);
    vi.advanceTimersByTime(waitMs / 2);
    send(view);

    vi.advanceTimersByTime(waitMs / 2);

    expect(store.get(legalActionsAtom)).toContain("stand");
  });
});

// You get 10-10 against the dealer's 10-10: a push once you stand.
const PUSH_SHOE: Hand = ["ST", "DT", "HT", "CT"];
const WHOLE_BALANCE_CHIPS: BetChips = [1000];

/** Bets all of a fresh seat's balance into a push. */
async function betWholeBalance() {
  const store = createStore();
  const table = createLocalTable({ shuffle: stackedShuffle(PUSH_SHOE) });
  const timeline = quietTimeline();
  bindTableConnection(store, table, timeline);
  await Promise.resolve();
  store.set(sendIntentAtom, {
    type: "bet",
    amountCents: STARTING_BALANCE_CENTS,
  });
  await Promise.resolve();
  await Promise.resolve();
  return { store, timeline };
}

/** The bet panel's chips after a render, as BottomBar holds them. */
function held(store: Store, chips: BetChips): BetChips {
  const view = store.get(displayedViewAtom);
  if (view === null) {
    throw new Error("The scene shows no view");
  }
  return keptChips(
    chips,
    view.rules,
    store.get(latestBalanceCentsAtom) ?? 0,
    store.get(placingBetAtom),
  );
}

describe("a bet of your whole balance that pushes", () => {
  it("isn't placing a bet while the bet lands", async () => {
    const { store } = await betWholeBalance();

    expect(store.get(placingBetAtom)).toBe(false);
  });

  it("keeps its chips for the next bet", async () => {
    const { store, timeline } = await betWholeBalance();
    let chips = held(store, WHOLE_BALANCE_CHIPS);
    vi.advanceTimersByTime(LATER_MS);
    store.set(sendIntentAtom, { type: "stand" });
    await Promise.resolve();
    await Promise.resolve();
    chips = held(store, chips);

    timeline.advance(performance.now() + LATER_MS);
    chips = held(store, chips);

    expect(chips).toEqual(WHOLE_BALANCE_CHIPS);
  });

  it("places a bet again once the push has landed", async () => {
    const { store, timeline } = await betWholeBalance();
    vi.advanceTimersByTime(LATER_MS);
    store.set(sendIntentAtom, { type: "stand" });
    await Promise.resolve();
    await Promise.resolve();

    timeline.advance(performance.now() + LATER_MS);

    expect(store.get(placingBetAtom)).toBe(true);
  });
});

// At 1,000 credits the row stands at 25 to 1K. A bet of 980 leaves 20.
const ALL_BUT_TWENTY_CENTS = 98_000;
const STARTING_ROW_TOP = 1000;

describe("a bet that leaves less than the row's smallest chip", () => {
  it("holds the row still while the bet lands", async () => {
    const store = await boundStore();
    store.set(sendIntentAtom, {
      type: "bet",
      amountCents: ALL_BUT_TWENTY_CENTS,
    });
    await Promise.resolve();
    await Promise.resolve();
    const view = store.get(displayedViewAtom);
    if (view === null) {
      throw new Error("The scene shows no view");
    }

    const { row } = heldChipWindow(
      { seat: 3, top: STARTING_ROW_TOP },
      3,
      view.rules,
      store.get(latestBalanceCentsAtom) ?? 0,
      store.get(placingBetAtom),
    );

    expect(row?.top).toBe(STARTING_ROW_TOP);
  });
});

// You stand on 5-6 against the dealer's 9 and 7, who draws 2 to 18.
const LOSING_SHOE: Hand = ["H5", "S9", "D6", "C7", "H2"];

/** Bets the whole balance on a losing hand, with the scene caught up or not. */
async function broke({ landed }: { landed: boolean }) {
  const store = createStore();
  const table = createLocalTable({ shuffle: stackedShuffle(LOSING_SHOE) });
  const timeline = quietTimeline();
  bindTableConnection(store, table, timeline);
  await Promise.resolve();
  store.set(sendIntentAtom, {
    type: "bet",
    amountCents: STARTING_BALANCE_CENTS,
  });
  await Promise.resolve();
  vi.advanceTimersByTime(LATER_MS);
  store.set(sendIntentAtom, { type: "stand" });
  await Promise.resolve();
  if (landed) {
    timeline.advance(performance.now() + LATER_MS);
  }
  return { store, timeline };
}

/** Broke with the scene caught up, then a marker taken and its credit still to land. */
async function withMarkerTaken() {
  const { store, timeline } = await broke({ landed: true });
  store.set(takeMarkerAtom);
  await Promise.resolve();
  return { store, timeline };
}

/** You leave on 16 against the dealer's 7 and 8, who draws a 9 and busts. */
async function leftMidRound() {
  const store = createStore();
  const table = createLocalTable({
    shuffle: stackedShuffle([...DEALING_SHOE, "H9"]),
  });
  const timeline = quietTimeline();
  bindTableConnection(store, table, timeline);
  await Promise.resolve();
  store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
  await Promise.resolve();
  vi.advanceTimersByTime(LATER_MS);
  timeline.advance(performance.now() + LATER_MS);
  store.set(sendIntentAtom, { type: "leave" });
  await Promise.resolve();
  return { store, timeline };
}

describe("your balance as you leave and sit", () => {
  it("holds what your seat showed until the hand you left settles", async () => {
    const { store } = await leftMidRound();

    expect(store.get(balanceCentsAtom)).toBe(
      STARTING_BALANCE_CENTS - BET_CENTS,
    );
  });

  it("shows the wallet once the hand you left has settled", async () => {
    const { store, timeline } = await leftMidRound();

    timeline.advance(performance.now() + 2 * LATER_MS);

    expect(store.get(balanceCentsAtom)).toBe(
      STARTING_BALANCE_CENTS + BET_CENTS,
    );
  });

  it("stays the same while you sit down", async () => {
    const { store, timeline } = await leftMidRound();
    timeline.advance(performance.now() + 2 * LATER_MS);

    store.set(sitAtom, OTHER_SEAT);
    await Promise.resolve();

    expect(store.get(balanceCentsAtom)).toBe(
      STARTING_BALANCE_CENTS + BET_CENTS,
    );
  });

  it("shows your new seat's once you've landed in it", async () => {
    const { store, timeline } = await leftMidRound();
    timeline.advance(performance.now() + 2 * LATER_MS);
    store.set(sitAtom, OTHER_SEAT);
    await Promise.resolve();

    timeline.advance(performance.now() + 3 * LATER_MS);

    expect(store.get(balanceCentsAtom)).toBe(
      STARTING_BALANCE_CENTS + BET_CENTS,
    );
  });
});

describe("canTakeMarkerAtom", () => {
  it("is false while you can still bet", async () => {
    const store = await boundStore();

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });

  it("is false while the losing round is still landing", async () => {
    const { store } = await broke({ landed: false });

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });

  it("is true once you're broke and the scene has caught up", async () => {
    const { store } = await broke({ landed: true });

    expect(store.get(canTakeMarkerAtom)).toBe(true);
  });

  it("is false once the marker's credit lands", async () => {
    const { store, timeline } = await withMarkerTaken();

    timeline.advance(performance.now() + LATER_MS);

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });
});

// Seat 3 gets 10-9 and seat 5 gets 10-8, against the dealer's 7 or ace.
const SEVEN_UP: Hand = ["ST", "HT", "D7", "S9", "H8", "CT"];
const ACE_UP: Hand = ["ST", "HT", "DA", "S9", "H8", "C7"];

/** Whether seat 3 has a bet on the table after these intents. */
function hasBetOut(
  shoeTop: Hand,
  intents: ReadonlyArray<TableIntent>,
): boolean {
  let state = seatedTable([3, 5], { shoeTop });
  for (const intent of intents) {
    state = applied(state, intent).state;
  }
  const store = createStore();
  store.set(tableViewAtom, viewFor(state, [3]));
  return store.get(hasBetOutAtom);
}

const YOUR_BET = { type: "bet", seat: 3, amountCents: BET_CENTS } as const;
const THEIR_BET = { type: "bet", seat: 5, amountCents: BET_CENTS } as const;

describe("hasBetOutAtom", () => {
  it("is false before you bet", () => {
    expect(hasBetOut(SEVEN_UP, [])).toBe(false);
  });

  it("is true for a bet placed before the lock", () => {
    expect(hasBetOut(SEVEN_UP, [YOUR_BET])).toBe(true);
  });

  it("is true on your turn", () => {
    expect(hasBetOut(SEVEN_UP, [YOUR_BET, THEIR_BET])).toBe(true);
  });

  it("is true while another seat acts after you", () => {
    expect(
      hasBetOut(SEVEN_UP, [YOUR_BET, THEIR_BET, { type: "stand", seat: 3 }]),
    ).toBe(true);
  });

  it("is true while insurance is open", () => {
    expect(hasBetOut(ACE_UP, [YOUR_BET, THEIR_BET])).toBe(true);
  });

  it("is false in a round you didn't bet on", () => {
    expect(hasBetOut(SEVEN_UP, [THEIR_BET, { type: "sitOut", seat: 3 }])).toBe(
      false,
    );
  });

  it("is false for the hand of the player who had your seat before you", () => {
    expect(
      hasBetOut(SEVEN_UP, [
        YOUR_BET,
        THEIR_BET,
        { type: "leave", seat: 3 },
        { type: "join", seat: 3, balanceCents: STARTING_BALANCE_CENTS },
      ]),
    ).toBe(false);
  });
});

describe("leaving", () => {
  it("is offered with no bet out", async () => {
    const store = await boundStore();

    expect(store.get(legalActionsAtom)).toContain("leave");
  });

  it("isn't offered on your turn", async () => {
    const { store, timeline } = await dealing();
    vi.advanceTimersByTime(LATER_MS);
    timeline.advance(performance.now() + LATER_MS);

    expect(store.get(legalActionsAtom)).not.toContain("leave");
  });
});

describe("announcing a hand you left", () => {
  it("says how it turned out", async () => {
    const { store, timeline } = await leftMidRound();

    timeline.advance(performance.now() + 2 * LATER_MS);

    expect(store.get(announcementAtom)?.text).toContain("You win 10 credits.");
  });

  it("moves on to your new seat once that round is over", async () => {
    const { store, timeline } = await leftMidRound();
    timeline.advance(performance.now() + 2 * LATER_MS);
    store.set(sitAtom, OTHER_SEAT);
    await Promise.resolve();
    timeline.advance(performance.now() + 3 * LATER_MS);
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
    await Promise.resolve();

    timeline.advance(performance.now() + 4 * LATER_MS);

    expect(store.get(announcementAtom)?.text).toContain("You're dealt");
  });
});

describe("openSeatsAtom", () => {
  it("offers no seat while you hold one", async () => {
    const store = await boundStore();

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("offers none while the hand you left is still landing", async () => {
    const { store } = await leftMidRound();

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("offers every empty seat once the hand you left has settled", async () => {
    const { store, timeline } = await leftMidRound();

    timeline.advance(performance.now() + 2 * LATER_MS);

    expect(store.get(openSeatsAtom)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("leaves out a seat someone else holds", async () => {
    const { store, timeline } = await leftMidRound();
    timeline.advance(performance.now() + 2 * LATER_MS);
    const other = { balanceCents: 0, betCents: null, satOut: false };

    store.set(
      tableViewAtom,
      (view) => view && { ...view, seats: { [OTHER_SEAT]: other } },
    );

    expect(store.get(openSeatsAtom)).toEqual([1, 2, 3, 4, 6, 7]);
  });

  it("offers none while you're too broke to sit", async () => {
    const { store, timeline } = await broke({ landed: true });

    store.set(sendIntentAtom, { type: "leave" });
    await Promise.resolve();
    timeline.advance(performance.now() + 2 * LATER_MS);

    expect(store.get(openSeatsAtom)).toEqual([]);
  });
});

describe("canTakeMarkerAtom once you've left your seat", () => {
  it("is true while you're broke", async () => {
    const { store, timeline } = await broke({ landed: true });

    store.set(sendIntentAtom, { type: "leave" });
    await Promise.resolve();
    timeline.advance(performance.now() + 2 * LATER_MS);

    expect(store.get(canTakeMarkerAtom)).toBe(true);
  });

  it("is false while you can still bet", async () => {
    const { store, timeline } = await leftMidRound();

    timeline.advance(performance.now() + 2 * LATER_MS);

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });

  it("is false once the marker is in your wallet", async () => {
    const { store, timeline } = await broke({ landed: true });
    store.set(sendIntentAtom, { type: "leave" });
    await Promise.resolve();
    timeline.advance(performance.now() + 2 * LATER_MS);

    store.set(takeMarkerAtom);
    await Promise.resolve();

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });
});

describe("debtCentsAtom", () => {
  it("keeps the old debt while the marker's credit is landing", async () => {
    const { store } = await withMarkerTaken();

    expect(store.get(debtCentsAtom)).toBe(0);
  });

  it("raises the debt by a marker once its credit lands", async () => {
    const { store, timeline } = await withMarkerTaken();

    timeline.advance(performance.now() + LATER_MS);

    expect(store.get(debtCentsAtom)).toBe(MARKER_CENTS);
  });
});

describe("the stats atoms", () => {
  it("hold a round back while it's still landing", async () => {
    const { store } = await broke({ landed: false });

    expect(store.get(seatStatsAtom)).toEqual(NO_SEAT_STATS);
  });

  it("add your round once it lands", async () => {
    const { store } = await broke({ landed: true });

    expect(store.get(seatStatsAtom)).toMatchObject({
      rounds: 1,
      lost: 1,
      netCents: -STARTING_BALANCE_CENTS,
    });
  });

  it("add the table's round once it lands", async () => {
    const { store } = await broke({ landed: true });

    expect(store.get(tableStatsAtom).rounds).toBe(1);
  });

  it("leave a marker out of the net", async () => {
    const { store, timeline } = await withMarkerTaken();

    timeline.advance(performance.now() + LATER_MS);

    expect(store.get(seatStatsAtom).netCents).toBe(-STARTING_BALANCE_CENTS);
  });

  it("start again with a new connection", async () => {
    const { store } = await broke({ landed: true });

    bindTableConnection(store, createLocalTable(), quietTimeline());

    expect([store.get(seatStatsAtom), store.get(tableStatsAtom)]).toEqual([
      NO_SEAT_STATS,
      NO_TABLE_STATS,
    ]);
  });
});
