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

describe.each(TURN_ACTIONS)("a late $type", (action) => {
  const firstHand = after(dealt(SPLIT_SHOE), [{ type: "split", seat: 1 }]);
  const turnSeq = firstHand.nextDeadline?.id ?? -1;

  it("is one from before the turn started", () => {
    expect(isLate(firstHand, action, turnSeq - 1)).toBe(true);
  });

  it("isn't one from the view the turn started in", () => {
    expect(isLate(firstHand, action, turnSeq)).toBe(false);
  });

  it("isn't one from before others came and went", () => {
    expect(isLate(after(firstHand, VISIT), action, turnSeq)).toBe(false);
  });

  it("is one meant for the split hand before", () => {
    const secondHand = expired(firstHand);

    expect(isLate(secondHand, action, firstHand.seq)).toBe(true);
  });

  it("is one from before the hand's last card", () => {
    const hit = after(firstHand, [{ type: "hit", seat: 1 }]);

    expect(isLate(hit, action, firstHand.seq)).toBe(true);
  });
});

describe.each(OFFER_ANSWERS)("a late $type answer", (action) => {
  const offered = dealt(INSURANCE_SHOE);
  const offerSeq = offered.nextDeadline?.id ?? -1;

  it("is one from before the offer opened", () => {
    expect(isLate(offered, action, offerSeq - 1)).toBe(true);
  });

  it("isn't one from the view the offer opened in", () => {
    expect(isLate(offered, action, offerSeq)).toBe(false);
  });

  it("isn't one from before another player answered", () => {
    const answered = after(offered, [
      ...VISIT,
      { type: "evenMoney", seat: 1, take: true },
    ]);

    expect(answered.seq).toBeGreaterThan(offerSeq);
    expect(isLate(answered, action, offerSeq)).toBe(false);
  });
});

describe.each(BETTING_ACTIONS)("a late $type", (action) => {
  const firstWindow = seatedTable([1, 2], { shoeTop: SPLIT_SHOE });
  const lastTurn = after(dealt(SPLIT_SHOE), [{ type: "stand", seat: 1 }]);
  const nextWindow = after(lastTurn, [{ type: "stand", seat: 2 }]);

  it("is one from before the last bets locked", () => {
    expect(isLate(nextWindow, action, firstWindow.seq)).toBe(true);
  });

  it("is one from before the last round ended", () => {
    expect(isLate(nextWindow, action, lastTurn.seq)).toBe(true);
  });

  it("isn't one from the view the round ended in", () => {
    expect(isLate(nextWindow, action, nextWindow.seq)).toBe(false);
  });

  it("isn't one from before others bet in the same window", () => {
    const busy = after(nextWindow, [
      ...VISIT,
      { type: "bet", seat: 2, amountCents: BET_CENTS },
      { type: "withdrawBet", seat: 2 },
      { type: "bet", seat: 2, amountCents: 2 * BET_CENTS },
    ]);

    expect(isLate(busy, action, nextWindow.seq)).toBe(false);
  });

  it("isn't one from a new table's first window", () => {
    expect(isLate(firstWindow, action, 0)).toBe(false);
  });

  it("is one from a window that closed with no bets", () => {
    const open = after(firstWindow, [
      { type: "bet", seat: 1, amountCents: BET_CENTS },
      { type: "withdrawBet", seat: 1 },
    ]);
    const reopened = expired(open);

    expect(isLate(reopened, action, open.seq)).toBe(true);
    expect(isLate(reopened, action, reopened.seq)).toBe(false);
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
