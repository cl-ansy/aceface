import type { Store } from "jotai";
import { describe, expect, it } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import {
  lostSeatAtom,
  payDebtAtom,
  sendIntentAtom,
  sitAtom,
  takeMarkerAtom,
} from "@/state/blackjackAtoms";
import {
  BALANCE_CENTS,
  bet,
  BET_CENTS,
  DEBT_CENTS,
  fakeClock,
  LANDED_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

fakeClock();

const HOUR_MS = 3_600_000;
// How many bets in a row the table lets a player miss.
const MISSED_BETS = 3;
// One seat gets 10-8, against the dealer's 7 and 10.
const EIGHTEEN_V_SEVENTEEN: Hand = ["HT", "D7", "H8", "CT"];

/** An idle table has let everyone's seat go. */
function releasedForIdling() {
  const table = sharedTable({ seats: [1, YOU] });
  table.expire();
  table.wait(LANDED_MS);
  table.report(BALANCE_CENTS);
  return table;
}

describe("lostSeatAtom", () => {
  it("is set when the table has been idle too long", () => {
    const { store } = releasedForIdling();

    expect(store.get(lostSeatAtom)).toEqual({ balanceCents: BALANCE_CENTS });
  });

  it("is set when you've missed too many bets", () => {
    const { store, play, expire, wait } = sharedTable({
      seats: [YOU, 5],
      shoeTop: Array.from(
        { length: MISSED_BETS },
        () => EIGHTEEN_V_SEVENTEEN,
      ).flat(),
    });
    for (let missed = 1; missed < MISSED_BETS; missed += 1) {
      play(bet(5));
      expire();
      play({ type: "stand", seat: 5 });
    }

    play(bet(5));
    expire();
    wait(LANDED_MS);

    expect(store.get(lostSeatAtom)).toEqual({ balanceCents: BALANCE_CENTS });
  });

  it("is set when you come back to find your seat gone", () => {
    const { store, status, expireUnheard, snapshot } = sharedTable({
      seats: [1, YOU],
    });
    status("reconnecting");
    expireUnheard();

    snapshot();

    expect(store.get(lostSeatAtom)).toEqual({ balanceCents: BALANCE_CENTS });
  });

  it("stays null when you come back from leaving", () => {
    const { store, status, playUnheard, snapshot } = sharedTable({
      seats: [1, YOU],
    });
    store.set(sendIntentAtom, { type: "leave" });
    status("reconnecting");
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("stays null when you were away longer than an answer takes", () => {
    const { store, status, playUnheard, snapshot, wait } = sharedTable({
      seats: [1, YOU],
    });
    store.set(sendIntentAtom, { type: "leave" });
    status("reconnecting");
    playUnheard({ type: "leave", seat: YOU });
    wait(HOUR_MS);

    snapshot();

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("is set later on when an earlier leave never arrived", () => {
    const { store, status, expireUnheard, snapshot } = sharedTable({
      seats: [1, YOU],
    });
    store.set(sendIntentAtom, { type: "leave" });
    status("reconnecting");
    snapshot();
    expireUnheard();

    snapshot();

    expect(store.get(lostSeatAtom)).not.toBeNull();
  });

  it("is set for a seat you took after leaving another", () => {
    const { store, play, seatYou, status, expireUnheard, snapshot } =
      sharedTable({ seats: [1, YOU] });
    store.set(sendIntentAtom, { type: "leave" });
    play({ type: "leave", seat: YOU });
    seatYou(5);
    status("reconnecting");
    expireUnheard();

    snapshot();

    expect(store.get(lostSeatAtom)).not.toBeNull();
  });

  it("stays null when you may have left in another tab", () => {
    const { store, status, playUnheard, snapshot } = sharedTable({
      seats: [1, YOU],
    });
    status("openedElsewhere");
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("stays null when someone else loses theirs", () => {
    const { store, expire, wait } = sharedTable({ seats: [1], you: null });

    expire();
    wait(LANDED_MS);

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("stays null when you leave", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });

    play({ type: "leave", seat: YOU });
    wait(LANDED_MS);

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("waits out a quiet tab", () => {
    const { store, wait } = releasedForIdling();

    wait(HOUR_MS);

    expect(store.get(lostSeatAtom)).not.toBeNull();
  });

  it("stays through a reconnect", () => {
    const { store, snapshot } = releasedForIdling();

    snapshot();

    expect(store.get(lostSeatAtom)).not.toBeNull();
  });

  it.each([
    {
      act: "sit",
      balanceCents: BALANCE_CENTS,
      run: (store: Store) => store.set(sitAtom, YOU),
    },
    {
      act: "take a marker",
      balanceCents: 0,
      run: (store: Store) => store.set(takeMarkerAtom),
    },
    {
      act: "pay back debt",
      balanceCents: BALANCE_CENTS,
      run: (store: Store) => store.set(payDebtAtom, BET_CENTS),
    },
  ])("is over once you $act", ({ balanceCents, run }) => {
    const { store, report } = releasedForIdling();
    report(balanceCents, { debtCents: DEBT_CENTS });

    run(store);

    expect(store.get(lostSeatAtom)).toBeNull();
  });
});
