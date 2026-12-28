import { describe, expect, it } from "vitest";

import { isLate } from "./host.ts";
import type { PlayerAction, TableIntent } from "./intents.ts";
import type { Hand, TableState } from "./state.ts";
import { applied, seatedTable } from "./testing/tables.ts";

const BET_CENTS = 1000;
// Seats 1 and 2 get 8-8 and 17 against a 6. Split, seat 1's hands start as 11 and 10.
const SPLIT_SHOE: Hand = ["S8", "H9", "D6", "H8", "D8", "CT", "C3", "D2"];
// Seats 1 and 2 get a blackjack and 17 against an ace, with a 7 under it.
const INSURANCE_SHOE: Hand = ["ST", "S8", "HA", "SA", "C9", "D7"];

const TURN_ACTIONS: ReadonlyArray<PlayerAction> = [
  { type: "hit" },
  { type: "stand" },
  { type: "double" },
  { type: "split" },
  { type: "surrender" },
];
const OFFER_ANSWERS: ReadonlyArray<PlayerAction> = [
  { type: "insurance", take: true },
  { type: "evenMoney", take: true },
];
const BETTING_ACTIONS: ReadonlyArray<PlayerAction> = [
  { type: "bet", amountCents: BET_CENTS },
  { type: "withdrawBet" },
  { type: "sitOut" },
];
const HIT: PlayerAction = { type: "hit" };
const INSURE: PlayerAction = { type: "insurance", take: true };
const BET: PlayerAction = { type: "bet", amountCents: BET_CENTS };
const LEAVE: PlayerAction = { type: "leave" };

function after(
  start: TableState,
  intents: ReadonlyArray<TableIntent>,
): TableState {
  return intents.reduce((state, intent) => applied(state, intent).state, start);
}

function expired(state: TableState): TableState {
  return after(state, [
    { type: "timerExpired", deadlineId: state.nextDeadline?.id ?? -1 },
  ]);
}

function dealt(shoeTop: Hand): TableState {
  return after(seatedTable([1, 2], { shoeTop }), [
    { type: "bet", seat: 1, amountCents: BET_CENTS },
    { type: "bet", seat: 2, amountCents: BET_CENTS },
  ]);
}

/** Other players coming and going, which opens nothing. */
const VISIT: ReadonlyArray<TableIntent> = [
  { type: "join", seat: 7, balanceCents: BET_CENTS },
  { type: "leave", seat: 7 },
];

describe("a turn's action", () => {
  const firstHand = after(dealt(SPLIT_SHOE), [{ type: "split", seat: 1 }]);
  const turnSeq = firstHand.nextDeadline?.id ?? -1;

  it.each(TURN_ACTIONS)(
    "is late from before the turn started, and not from then on: $type",
    (action) => {
      expect([
        isLate(firstHand, action, turnSeq - 1),
        isLate(firstHand, action, turnSeq),
      ]).toEqual([true, false]);
    },
  );

  it("isn't late from before others came and went", () => {
    expect(isLate(after(firstHand, VISIT), HIT, turnSeq)).toBe(false);
  });

  it("is late when it's meant for the split hand before", () => {
    expect(isLate(expired(firstHand), HIT, firstHand.seq)).toBe(true);
  });

  it("is late from before the hand's last card", () => {
    const hit = after(firstHand, [{ type: "hit", seat: 1 }]);

    expect(isLate(hit, HIT, firstHand.seq)).toBe(true);
  });
});

describe("an answer to an offer", () => {
  const offered = dealt(INSURANCE_SHOE);
  const offerSeq = offered.nextDeadline?.id ?? -1;

  it.each(OFFER_ANSWERS)(
    "is late from before the offer opened, and not from then on: $type",
    (action) => {
      expect([
        isLate(offered, action, offerSeq - 1),
        isLate(offered, action, offerSeq),
      ]).toEqual([true, false]);
    },
  );

  it("isn't late from before another player answered", () => {
    const answered = after(offered, [
      ...VISIT,
      { type: "evenMoney", seat: 1, take: true },
    ]);

    expect(answered.seq).toBeGreaterThan(offerSeq);
    expect(isLate(answered, INSURE, offerSeq)).toBe(false);
  });
});

describe("a betting window's action", () => {
  const firstWindow = seatedTable([1, 2], { shoeTop: SPLIT_SHOE });
  const lastTurn = after(dealt(SPLIT_SHOE), [{ type: "stand", seat: 1 }]);
  const nextWindow = after(lastTurn, [{ type: "stand", seat: 2 }]);

  it.each(BETTING_ACTIONS)(
    "is late from before the last round ended, and not from then on: $type",
    (action) => {
      expect([
        isLate(nextWindow, action, lastTurn.seq),
        isLate(nextWindow, action, nextWindow.seq),
      ]).toEqual([true, false]);
    },
  );

  it("is late from before the last bets locked", () => {
    expect(isLate(nextWindow, BET, firstWindow.seq)).toBe(true);
  });

  it("isn't late from before others bet in the same window", () => {
    const busy = after(nextWindow, [
      ...VISIT,
      { type: "bet", seat: 2, amountCents: BET_CENTS },
      { type: "withdrawBet", seat: 2 },
      { type: "bet", seat: 2, amountCents: 2 * BET_CENTS },
    ]);

    expect(isLate(busy, BET, nextWindow.seq)).toBe(false);
  });

  it("isn't late from a new table's first window", () => {
    expect(isLate(firstWindow, BET, 0)).toBe(false);
  });

  it("is late from a window that closed with no bets", () => {
    const open = after(firstWindow, [
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      { type: "withdrawBet", seat: 1 },
    ]);
    const reopened = expired(open);

    expect([
      isLate(reopened, BET, open.seq),
      isLate(reopened, BET, reopened.seq),
    ]).toEqual([true, false]);
  });
});

describe("a leave", () => {
  it.each([
    ["a turn", dealt(SPLIT_SHOE)],
    ["an offer", dealt(INSURANCE_SHOE)],
    ["the next window", expired(expired(dealt(SPLIT_SHOE)))],
  ])("is never late for %s", (_, state) => {
    expect(isLate(state, LEAVE, 0)).toBe(false);
  });
});
