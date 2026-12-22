import { describe, expect, it } from "vitest";

import { DECK } from "../cards.ts";
import {
  answerShuffles,
  applyIntent,
  MAX_SEATS_PER_PLAYER,
  sitRejection,
  walletChangeCents,
} from "./host.ts";
import type { Shuffle } from "./host.ts";
import type { TableIntent } from "./intents.ts";
import type { ReduceResult } from "./reducer.ts";
import {
  createTableRules,
  DEFAULT_TABLE_RULES,
  SEAT_NUMBERS,
} from "./rules.ts";
import { createTable } from "./state.ts";
import type { Hand, TableState } from "./state.ts";
import { openTime } from "./testing/scenarioRunner.ts";
import { applied, eventTypes, seatedTable } from "./testing/tables.ts";

const NOW = 0;
const BET_CENTS = 1000;
const STALE_DEADLINE_ID = -1;
const ONE_DECK = { deckCount: 1 } as const;
// The seat gets 10-9 against the dealer's 10-7: no natural, so it can stand.
const STAND_SHOE: Hand = ["ST", "DT", "H9", "C7"];

const inOrder = (cards: Hand) => cards;

/** Seat 1 waiting to act in a round that has already taken out the cut card. */
function lastRoundOfShoe(): TableState {
  const seated = seatedTable([1], { rules: ONE_DECK, shoeTop: STAND_SHOE });
  const { state } = applied(seated, {
    type: "bet",
    seat: 1,
    amountCents: BET_CENTS,
  });
  return { ...state, shoe: { ...state.shoe, cutCardReached: true } };
}

function standOnLastRound(shuffle: Shuffle): ReduceResult {
  const state = lastRoundOfShoe();
  return applyIntent(
    state,
    { type: "stand", seat: 1 },
    openTime(state),
    shuffle,
  );
}

describe("applyIntent", () => {
  it("answers the shuffle an intent leads to after the intent's own events", () => {
    const result = standOnLastRound(inOrder);

    const events = result.kind === "applied" ? result.events : [];
    expect(eventTypes(events).slice(-3)).toEqual([
      "roundEnded",
      "shuffleNeeded",
      "shoeShuffled",
    ]);
  });

  it("returns a state that isn't waiting on a shuffle", () => {
    const result = standOnLastRound(inOrder);

    expect(result).toMatchObject({
      kind: "applied",
      state: { pendingShuffle: null },
    });
  });

  it("loads the shoe in the shuffle's order", () => {
    const result = standOnLastRound((cards) => cards.toReversed());

    expect(result).toMatchObject({
      state: { shoe: { cards: DECK.toReversed() } },
    });
  });

  it("returns the same state object for a stale timer", () => {
    const state = lastRoundOfShoe();

    const result = applyIntent(
      state,
      { type: "timerExpired", deadlineId: STALE_DEADLINE_ID },
      NOW,
      inOrder,
    );

    expect(result.kind === "applied" && result.state).toBe(state);
  });

  it("returns the reason for a refused intent", () => {
    const result = applyIntent(
      seatedTable([1]),
      { type: "stand", seat: 1 },
      NOW,
      inOrder,
    );

    expect(result).toEqual({ kind: "rejected", reason: "wrongPhase" });
  });

  it("throws on a shuffle that loses cards", () => {
    expect(() => standOnLastRound(() => [])).toThrow("isn't a permutation");
  });
});

describe("answerShuffles", () => {
  it("shuffles a new table's shoe", () => {
    const { events } = answerShuffles(
      createTable(createTableRules(ONE_DECK)),
      NOW,
      inOrder,
    );

    expect(eventTypes(events)).toEqual(["shoeShuffled"]);
  });

  it("leaves a table with no shuffle pending as it is", () => {
    const state = seatedTable([1]);

    expect(answerShuffles(state, NOW, inOrder)).toEqual({ state, events: [] });
  });
});

describe("sitRejection", () => {
  const { minBetCents } = DEFAULT_TABLE_RULES;
  const ALLOWED_SEATS = SEAT_NUMBERS.slice(0, MAX_SEATS_PER_PLAYER);

  it("lets a player with no seat sit with the minimum bet", () => {
    expect(sitRejection(DEFAULT_TABLE_RULES, [], minBetCents)).toBeNull();
  });

  it("refuses a player who holds as many seats as they can", () => {
    expect(sitRejection(DEFAULT_TABLE_RULES, ALLOWED_SEATS, minBetCents)).toBe(
      "seatLimit",
    );
  });

  it("refuses a wallet under the minimum bet", () => {
    expect(sitRejection(DEFAULT_TABLE_RULES, [], minBetCents - 1)).toBe(
      "balanceTooLow",
    );
  });
});

describe("walletChangeCents", () => {
  const BALANCE_CENTS = 5000;
  const CREDIT_CENTS = 2000;
  const settled = {
    type: "handSettled",
    seq: 1,
    seat: 1,
    hand: 0,
    result: "win",
    netCents: 1000,
    creditCents: CREDIT_CENTS,
  } as const;
  const insurance = {
    type: "insuranceSettled",
    seq: 1,
    seat: 1,
    netCents: 1000,
    creditCents: CREDIT_CENTS,
  } as const;

  it("takes the seat's balance out as a player sits", () => {
    expect(
      walletChangeCents({
        type: "seatJoined",
        seq: 1,
        seat: 1,
        balanceCents: BALANCE_CENTS,
      }),
    ).toBe(-BALANCE_CENTS);
  });

  it.each(["seatLeft", "seatReleased"] as const)(
    "brings the seat's balance back on %s",
    (type) => {
      expect(
        walletChangeCents({
          type,
          seq: 1,
          seat: 1,
          balanceCents: BALANCE_CENTS,
        }),
      ).toBe(BALANCE_CENTS);
    },
  );

  it.each([settled, insurance])(
    "brings back what a $type pays a player who has left",
    (event) => {
      expect(walletChangeCents({ ...event, balanceCents: null })).toBe(
        CREDIT_CENTS,
      );
    },
  );

  it.each([settled, insurance])(
    "leaves a $type at the seat while its player is in it",
    (event) => {
      expect(walletChangeCents({ ...event, balanceCents: BALANCE_CENTS })).toBe(
        0,
      );
    },
  );

  it("leaves a bet at the seat", () => {
    expect(
      walletChangeCents({
        type: "betPlaced",
        seq: 1,
        seat: 1,
        amountCents: BET_CENTS,
        balanceCents: BALANCE_CENTS,
        deadlineAt: null,
      }),
    ).toBe(0);
  });

  // Seat 3 gets 20 and seat 5 gets 18. The dealer busts on 6-10-9.
  const BOTH_WIN_SHOE: Hand = ["ST", "S9", "D6", "HT", "D9", "CT", "C9"];

  it("moves a departed player's winnings past the player now in their seat", () => {
    let state = seatedTable([3, 5], { shoeTop: BOTH_WIN_SHOE });
    const intents: ReadonlyArray<TableIntent> = [
      { type: "bet", seat: 3, amountCents: BET_CENTS },
      { type: "bet", seat: 5, amountCents: BET_CENTS },
      { type: "leave", seat: 3 },
      { type: "join", seat: 3, balanceCents: BALANCE_CENTS },
    ];
    for (const intent of intents) {
      state = applied(state, intent).state;
    }

    const settledRound = applied(state, { type: "stand", seat: 5 });

    const walletCents = settledRound.events
      .map(walletChangeCents)
      .reduce((total, cents) => total + cents, 0);
    expect({
      walletCents,
      newPlayerCents: settledRound.state.seats[3]?.balanceCents,
    }).toEqual({ walletCents: 2 * BET_CENTS, newPlayerCents: BALANCE_CENTS });
  });
});
