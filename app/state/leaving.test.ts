import { describe, expect, it } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import {
  announcementAtom,
  balanceCentsAtom,
  canSendAtom,
  canTakeMarkerAtom,
  isBrokeAtom,
  leftSeatAtom,
  openSeatsAtom,
  repayableCentsAtom,
  seatStatsAtom,
  sentMessageAtom,
  sitAtom,
  takeMarkerAtom,
  yourHandSeatsAtom,
} from "@/state/blackjackAtoms";
import {
  BALANCE_CENTS,
  bet,
  BET_CENTS,
  DEBT_CENTS,
  fakeClock,
  LANDED_MS,
  NINETEEN_AND_EIGHTEEN,
  sharedTable,
  SIXTEEN_AND_EIGHTEEN,
  YOU,
} from "@/state/testing/sharedTable";

fakeClock();

describe("watching a table with no seat", () => {
  it("offers the empty seats while the others bet", () => {
    const { store, play } = sharedTable({ seats: [1, 2], you: null });

    play(bet(1), bet(2));

    expect(store.get(openSeatsAtom)).toEqual([3, 4, 5, 6, 7]);
  });

  it("takes away a seat as soon as someone sits in it", () => {
    const { store, play } = sharedTable({ seats: [1, 2], you: null });

    play({ type: "join", seat: 3, balanceCents: BALANCE_CENTS });

    expect(store.get(openSeatsAtom)).not.toContain(3);
  });

  it("holds back a seat until its last player's chips are gone", () => {
    const { store, play } = sharedTable({ seats: [1, 2], you: null });

    play({ type: "leave", seat: 2 });

    expect(store.get(openSeatsAtom)).not.toContain(2);
  });

  it("offers a seat once its last player's chips are gone", () => {
    const { store, play, wait } = sharedTable({ seats: [1, 2], you: null });
    play({ type: "leave", seat: 2 });

    wait(LANDED_MS);

    expect(store.get(openSeatsAtom)).toContain(2);
  });

  it("offers a marker while the others bet", () => {
    const { store, play, report } = sharedTable({ seats: [1, 2], you: null });
    report(0);

    play(bet(1));

    expect(store.get(canTakeMarkerAtom)).toBe(true);
  });

  it("asks for no marker while you can still bet", () => {
    const { store, connection } = sharedTable({ seats: [1], you: null });

    store.set(takeMarkerAtom);

    expect(connection.takeMarker).not.toHaveBeenCalled();
  });

  it("asks the table for the seat you pick", () => {
    const { store, connection } = sharedTable({ seats: [1], you: null });

    store.set(sitAtom, 5);

    expect(connection.sit).toHaveBeenCalledWith(5);
  });

  it("asks for no seat that someone else has", () => {
    const { store, connection } = sharedTable({ seats: [1], you: null });

    store.set(sitAtom, 1);

    expect(connection.sit).not.toHaveBeenCalled();
  });

  it("asks for no second seat before the table answers", () => {
    const { store, connection } = sharedTable({ seats: [1], you: null });
    store.set(sitAtom, 5);

    store.set(sitAtom, 6);

    expect(connection.sit).toHaveBeenCalledOnce();
  });

  it("holds the other seats while the table seats you", () => {
    const { store } = sharedTable({ seats: [1], you: null });

    store.set(sitAtom, 5);

    expect(store.get(canSendAtom)).toBe(false);
  });

  it("hears that you're seated", () => {
    const { store, seatYou } = sharedTable({ seats: [1], you: null });
    store.set(sitAtom, 5);

    seatYou(5);

    expect(store.get(sentMessageAtom)).toBeNull();
  });

  it("isn't seated by someone else sitting down", () => {
    const { store, play } = sharedTable({ seats: [1], you: null });
    store.set(sitAtom, 5);

    play({ type: "join", seat: 6, balanceCents: BALANCE_CENTS });

    expect(store.get(sentMessageAtom)).toEqual({ kind: "sit" });
  });
});

/** You leave a hand behind while seat 5 is still to act. */
function leftWithSeat5ToAct(shoeTop?: Hand) {
  const table = sharedTable({ seats: [YOU, 5], shoeTop });
  table.play(bet(YOU), bet(5));
  table.wait(LANDED_MS);
  table.play({ type: "leave", seat: YOU });
  table.report(BALANCE_CENTS - BET_CENTS);
  table.wait(LANDED_MS);
  return table;
}

describe("leaving a hand with other players still to act", () => {
  it("offers no seat while the round goes on", () => {
    const { store } = leftWithSeat5ToAct();

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("doesn't take you for broke while the hand can still pay", () => {
    const { store, report } = leftWithSeat5ToAct();

    report(0);

    expect(store.get(isBrokeAtom)).toBe(false);
  });

  it("offers no seat until the hand is paid", () => {
    const { store, play, wait } = leftWithSeat5ToAct();
    play({ type: "stand", seat: 5 });

    wait(LANDED_MS);

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("offers the seats once the round is over", () => {
    const { store, play, report, wait } = leftWithSeat5ToAct();
    play({ type: "stand", seat: 5 });
    report(BALANCE_CENTS + BET_CENTS);

    wait(LANDED_MS);

    expect(store.get(openSeatsAtom)).toContain(YOU);
  });
});

/** A reconnect while seat 5 is still to act. */
function reconnectedWithSeat5ToAct() {
  const table = leftWithSeat5ToAct();
  table.status("reconnecting");
  table.snapshot();
  table.status("online");
  return table;
}

describe("a link that drops after you leave a hand", () => {
  it("offers no seat while the round goes on", () => {
    const { store } = reconnectedWithSeat5ToAct();

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("holds the payout until the cards have landed", () => {
    const { store, play, report } = reconnectedWithSeat5ToAct();
    play({ type: "stand", seat: 5 });

    report(BALANCE_CENTS + BET_CENTS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS - BET_CENTS);
  });

  it("shows the payout once they have", () => {
    const { store, play, report, wait } = reconnectedWithSeat5ToAct();
    play({ type: "stand", seat: 5 });
    report(BALANCE_CENTS + BET_CENTS);

    wait(LANDED_MS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS + BET_CENTS);
  });

  it("offers the seats once the round is over", () => {
    const { store, play, report, wait } = reconnectedWithSeat5ToAct();
    play({ type: "stand", seat: 5 });
    report(BALANCE_CENTS + BET_CENTS);

    wait(LANDED_MS);

    expect(store.get(openSeatsAtom)).toContain(YOU);
  });

  it("forgets the hand when its round ended meanwhile", () => {
    const { store, playUnheard, snapshot } = leftWithSeat5ToAct();
    playUnheard({ type: "stand", seat: 5 });

    snapshot();

    expect(store.get(leftSeatAtom)).toBeNull();
  });

  it("forgets the hand when a later round shows the same dealer card", () => {
    const { store, playUnheard, seatOther, snapshot } = leftWithSeat5ToAct([
      ...NINETEEN_AND_EIGHTEEN,
      // The next round, also against a 7, with seat 3's new player leaving it.
      ...(["S2", "S3", "D7", "S4", "S5", "C9"] as const),
    ]);
    playUnheard({ type: "stand", seat: 5 });
    seatOther(YOU);
    playUnheard(bet(YOU));
    playUnheard(bet(5));
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(leftSeatAtom)).toBeNull();
  });

  it("remembers a leave the bets locked ahead of as it dropped", () => {
    const { store, play, playUnheard, snapshot } = sharedTable({
      seats: [YOU, 5],
    });
    play(bet(YOU));
    playUnheard(bet(5));
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(leftSeatAtom)).toBe(YOU);
  });

  it("remembers a leave that went through as it dropped", () => {
    const { store, play, playUnheard, snapshot, wait } = sharedTable({
      seats: [YOU, 5],
    });
    play(bet(YOU), bet(5));
    wait(LANDED_MS);
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(leftSeatAtom)).toBe(YOU);
  });
});

/** The table pays you before the scene has shown how the hand ended. */
function paidAfterReload() {
  const table = sharedTable({ seats: [1, 5], you: null, isPaid: false });
  table.play(bet(1), bet(5), { type: "leave", seat: 1 });
  table.wait(LANDED_MS);
  table.play({ type: "stand", seat: 5 });
  table.report(BALANCE_CENTS);
  return table;
}

describe("a page reloaded while a hand you left is in play", () => {
  it("offers no seat without a wallet", () => {
    const { store } = sharedTable({ seats: [1], you: null, isPaid: false });

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("holds the payout until the cards have landed", () => {
    const { store } = paidAfterReload();

    expect(store.get(balanceCentsAtom)).toBeNull();
  });

  it("shows the payout once they have", () => {
    const { store, wait } = paidAfterReload();

    wait(LANDED_MS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS);
  });
});

/** You leave with your whole balance bet. */
function leftAllIn({ isLocked }: { isLocked: boolean }) {
  const table = sharedTable({ seats: [YOU, 5] });
  table.play({ type: "bet", seat: YOU, amountCents: BALANCE_CENTS });
  if (isLocked) {
    table.play(bet(5));
  }
  table.wait(LANDED_MS);
  table.play({ type: "leave", seat: YOU });
  table.wait(LANDED_MS);
  return table;
}

describe("leaving with everything bet", () => {
  it.each([true, false])(
    "isn't being broke with bets locked: %s",
    (isLocked) => {
      const { store } = leftAllIn({ isLocked });

      expect(store.get(isBrokeAtom)).toBe(false);
    },
  );

  it("keeps a bet that hadn't locked in your balance", () => {
    const { store } = leftAllIn({ isLocked: false });

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS);
  });

  it("leaves a locked bet out of your balance", () => {
    const { store } = leftAllIn({ isLocked: true });

    expect(store.get(balanceCentsAtom)).toBe(0);
  });
});

/** You've left between rounds, and the money isn't back in your wallet yet. */
function leftBeforePaid({ hasLost = false } = {}) {
  const table = sharedTable({ seats: [YOU, 5], shoeTop: SIXTEEN_AND_EIGHTEEN });
  table.report(0, { debtCents: DEBT_CENTS });
  if (hasLost) {
    table.play({ type: "bet", seat: YOU, amountCents: BALANCE_CENTS }, bet(5));
    table.play({ type: "stand", seat: YOU }, { type: "stand", seat: 5 });
  }
  table.wait(LANDED_MS);
  table.play({ type: "leave", seat: YOU });
  table.wait(LANDED_MS);
  return table;
}

describe("leaving before your wallet has the money back", () => {
  it("isn't being broke, even with nothing left", () => {
    const { store } = leftBeforePaid({ hasLost: true });

    expect(store.get(isBrokeAtom)).toBe(false);
  });

  it("is being broke once the wallet comes back empty", () => {
    const { store, report } = leftBeforePaid({ hasLost: true });

    report(0);

    expect(store.get(isBrokeAtom)).toBe(true);
  });

  it("offers no seat", () => {
    const { store } = leftBeforePaid();

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("has nothing to pay debt back with", () => {
    const { store } = leftBeforePaid();

    expect(store.get(repayableCentsAtom)).toBe(0);
  });
});

/** The hand you left all in has ended, and the table hasn't paid you for it yet. */
function leftHandUnpaid({ isHeard }: { isHeard: boolean }) {
  const table = leftAllIn({ isLocked: true });
  table.report(0, { debtCents: DEBT_CENTS });
  if (isHeard) {
    table.play({ type: "stand", seat: 5 });
  } else {
    table.playUnheard({ type: "stand", seat: 5 });
    table.snapshot();
  }
  table.wait(LANDED_MS);
  return table;
}

describe.each([
  { how: "as you watch", isHeard: true },
  { how: "while the link is down", isHeard: false },
])("a hand you left that ends $how before it's paid", ({ isHeard }) => {
  it("doesn't leave you broke", () => {
    const { store } = leftHandUnpaid({ isHeard });

    expect(store.get(isBrokeAtom)).toBe(false);
  });

  it("offers the seats once it's paid", () => {
    const { store, report } = leftHandUnpaid({ isHeard });

    report(2 * BALANCE_CENTS);

    expect(store.get(openSeatsAtom)).toContain(YOU);
  });
});

/** Your leave arrives after seat 5's stand has ended the round, with the end still to land. */
function leftAsTheRoundEnded() {
  const table = sharedTable({ seats: [YOU, 5] });
  table.play(bet(YOU), bet(5), { type: "stand", seat: YOU });
  table.wait(LANDED_MS);
  table.play({ type: "stand", seat: 5 }, { type: "leave", seat: YOU });
  table.wait(LANDED_MS);
  return table;
}

describe("a leave that crosses the end of the round", () => {
  it("still says how your hand turned out", () => {
    const { store } = leftAsTheRoundEnded();

    expect(store.get(announcementAtom)?.text).toContain("You win 10 credits.");
  });

  it("still counts the round as yours", () => {
    const { store } = leftAsTheRoundEnded();

    expect(store.get(seatStatsAtom).rounds).toBe(1);
  });
});

describe("leftSeatAtom", () => {
  it("ends with its round when the next one lands with it", () => {
    const { store, play, wait } = leftWithSeat5ToAct();
    play({ type: "stand", seat: 5 }, bet(5));

    wait(LANDED_MS);

    expect(store.get(leftSeatAtom)).toBeNull();
  });
});

describe("yourHandSeatsAtom", () => {
  it("has your seat while your last hand lies there", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play(bet(YOU), bet(5), { type: "stand", seat: YOU });
    play({ type: "stand", seat: 5 });

    wait(LANDED_MS);

    expect(store.get(yourHandSeatsAtom)).toEqual([YOU]);
  });

  it("leaves out the hand of whoever sat there before you", () => {
    const { store, play, seatYou, wait } = sharedTable({
      seats: [1, 5],
      you: null,
    });
    play(bet(1), bet(5), { type: "stand", seat: 1 });
    play({ type: "stand", seat: 5 }, { type: "leave", seat: 5 });
    wait(LANDED_MS);

    seatYou(5);
    wait(LANDED_MS);

    expect(store.get(yourHandSeatsAtom)).toEqual([]);
  });

  it("has your seat for a round that ended while the link was down", () => {
    const { store, play, playUnheard, snapshot, wait } = sharedTable({
      seats: [YOU, 5],
    });
    play(bet(YOU), bet(5), { type: "stand", seat: YOU });
    wait(LANDED_MS);
    playUnheard({ type: "stand", seat: 5 });

    snapshot();

    expect(store.get(yourHandSeatsAtom)).toEqual([YOU]);
  });

  it("still leaves out an earlier player's hand after a reconnect", () => {
    const { store, play, seatYou, snapshot, wait } = sharedTable({
      seats: [1, 5],
      you: null,
    });
    play(bet(1), bet(5), { type: "stand", seat: 1 });
    play({ type: "stand", seat: 5 }, { type: "leave", seat: 5 });
    seatYou(5);
    wait(LANDED_MS);

    snapshot();

    expect(store.get(yourHandSeatsAtom)).toEqual([]);
  });

  it("has your seat again once you're dealt in", () => {
    const { store, play, seatYou, wait } = sharedTable({
      seats: [1, 5],
      you: null,
    });
    play(bet(1), bet(5), { type: "stand", seat: 1 });
    play({ type: "stand", seat: 5 }, { type: "leave", seat: 5 });
    seatYou(5);
    play(bet(1), bet(5));

    wait(LANDED_MS);

    expect(store.get(yourHandSeatsAtom)).toEqual([5]);
  });
});

describe("your balance after you leave", () => {
  it("holds until your wallet has the money", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });

    wait(LANDED_MS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS);
  });

  it("isn't taken for broke before your wallet has the money", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });

    wait(LANDED_MS);

    expect(store.get(isBrokeAtom)).toBe(false);
  });

  it("follows your wallet once it has the money", () => {
    const { store, play, report, wait } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });
    wait(LANDED_MS);

    report(BALANCE_CENTS + BET_CENTS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS + BET_CENTS);
  });
});
