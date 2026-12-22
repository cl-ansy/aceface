import { describe, expect, it } from "vitest";

import { DECK } from "../cards.ts";
import { answerShuffles, applyIntent } from "./host.ts";
import type { Shuffle } from "./host.ts";
import type { ReduceResult } from "./reducer.ts";
import { createTableRules } from "./rules.ts";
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
