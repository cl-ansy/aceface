import { createStore } from "jotai";
import type { Atom } from "jotai";
import { describe, expect, it, vi } from "vitest";

import type { RoundSummary } from "@game/blackjack/state";
import type { TableView } from "@game/blackjack/view";

import {
  createLocalTable,
  STARTING_BALANCE_CENTS,
} from "@/connection/LocalTable";
import type { TableConnection } from "@/connection/TableConnection";
import {
  balanceCentsAtom,
  bindTableConnection,
  dealerCardsAtom,
  lastRoundAtom,
  legalActionsAtom,
  seatCardsAtom,
  seatHandsAtom,
  sendIntentAtom,
  tableViewAtom,
  youAtom,
} from "@/state/blackjackAtoms";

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
};

async function firstSnapshot(): Promise<TableView | null> {
  let view: TableView | null = null;
  createLocalTable().subscribe((message) => {
    view = message.view;
  });
  await Promise.resolve();
  return view;
}

async function boundStore() {
  const store = createStore();
  bindTableConnection(store, createLocalTable());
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
    bindTableConnection(store, connection);

    store.set(sendIntentAtom, { type: "hit" });

    expect(connection.send).toHaveBeenCalledWith({ type: "hit" });
  });
});

describe("the derived atoms", () => {
  const derived: ReadonlyArray<[string, Atom<unknown>]> = [
    ["dealerCardsAtom", dealerCardsAtom],
    ["seatHandsAtom", seatHandsAtom(3)],
    ["seatCardsAtom", seatCardsAtom(3)],
    ["lastRoundAtom", lastRoundAtom],
    ["youAtom", youAtom],
    ["legalActionsAtom", legalActionsAtom],
    ["balanceCentsAtom", balanceCentsAtom],
  ];

  it.each(derived)("%s is null before the snapshot", (_, derivedAtom) => {
    const store = createStore();

    expect(store.get(derivedAtom)).toBeNull();
  });

  it("keeps an empty seat's hands across updates", async () => {
    const store = createStore();
    const view = await firstSnapshot();
    store.set(tableViewAtom, view);
    const before = store.get(seatHandsAtom(1));

    store.set(tableViewAtom, view && { ...view });

    expect(store.get(seatHandsAtom(1))).toBe(before);
  });

  it("keeps the dealer's empty cards across updates", async () => {
    const store = createStore();
    const view = await firstSnapshot();
    store.set(tableViewAtom, view);
    const before = store.get(dealerCardsAtom);

    store.set(tableViewAtom, view && { ...view });

    expect(store.get(dealerCardsAtom)).toBe(before);
  });

  it("keeps the last round's cards on a seat after the round ends", async () => {
    const store = createStore();
    const view = await firstSnapshot();

    store.set(tableViewAtom, view && { ...view, lastRound: LAST_ROUND });

    expect(store.get(seatCardsAtom(3))).toEqual([["H5", "D6", "H2"]]);
  });

  it("keeps the last round's dealer cards after the round ends", async () => {
    const store = createStore();
    const view = await firstSnapshot();

    store.set(tableViewAtom, view && { ...view, lastRound: LAST_ROUND });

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
