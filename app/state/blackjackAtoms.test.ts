import { createStore } from "jotai";
import type { Atom, Store } from "jotai";
import { describe, expect, it, vi } from "vitest";

import { publicView } from "@game/blackjack/project";
import type { Hand, RoundSummary } from "@game/blackjack/state";
import type { ClientEvent, TableView } from "@game/blackjack/view";

import {
  createLocalTable,
  LOCAL_SEAT,
  STARTING_BALANCE_CENTS,
} from "@/connection/LocalTable";
import type { TableConnection } from "@/connection/TableConnection";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { DisplayedListener } from "@/scene/blackjack/timeline/timeline";
import {
  announcementAtom,
  balanceCentsAtom,
  bindTableConnection,
  canBetAtom,
  dealerCardsAtom,
  displayedViewAtom,
  latestBalanceCentsAtom,
  legalActionsAtom,
  sendIntentAtom,
  tableViewAtom,
  timelineAtom,
  youAtom,
  yourSeatAtom,
} from "@/state/blackjackAtoms";

const BET_CENTS = 1000;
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
    view = message.view;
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

describe("bindTableConnection", () => {
  it("writes the snapshot view into the store", async () => {
    const store = await boundStore();

    expect(store.get(tableViewAtom)).toEqual(await firstSnapshot());
  });

  it("forwards intents from sendIntentAtom to the connection", () => {
    const store = createStore();
    const connection: TableConnection = {
      send: vi.fn(),
      subscribe: () => () => undefined,
      close: vi.fn(),
    };
    bindTableConnection(store, connection, quietTimeline());

    store.set(sendIntentAtom, { type: "hit" });

    expect(connection.send).toHaveBeenCalledWith({ type: "hit" });
  });

  it("hands every message to the timeline", async () => {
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

  it("offers the latest view's actions once the deal has landed", async () => {
    const { store, timeline } = await dealing();

    timeline.advance(performance.now() + LATER_MS);

    expect(store.get(legalActionsAtom)).toEqual(
      store.get(tableViewAtom)?.you?.actions,
    );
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
