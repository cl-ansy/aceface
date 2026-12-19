import { DECK } from "../cards.ts";
import type { CardName } from "../cards.ts";
import { emit } from "./draft.ts";
import type { Context } from "./draft.ts";
import type { Hand, TableState } from "./state.ts";

export function shuffleRejection(state: TableState): "wrongPhase" | null {
  return state.pendingShuffle === null ? "wrongPhase" : null;
}

function deckOrder(cards: Hand): Array<CardName> {
  return cards.toSorted((a, b) => DECK.indexOf(a) - DECK.indexOf(b));
}

function isPermutation(order: Hand, cards: Hand): boolean {
  if (order.length !== cards.length) {
    return false;
  }
  const expected = deckOrder(cards);
  return deckOrder(order).every((card, index) => card === expected[index]);
}

/** Loads the host's order into the shoe. A mid-round shuffle keeps the cut card out. */
export function applyShuffle(context: Context, order: Hand): void {
  const { state } = context;
  if (state.pendingShuffle === null) {
    throw new Error("No shuffle was asked for");
  }
  if (!isPermutation(order, state.pendingShuffle)) {
    throw new Error(
      "The shuffle order isn't a permutation of the cards asked for",
    );
  }
  const isMidRound = state.round !== null;
  state.shoe.cards = [...order];
  state.shoe.dealt = 0;
  if (!isMidRound) {
    state.shoe.cutCardReached = false;
    state.shoe.discards = [];
  }
  state.pendingShuffle = null;
  emit(context, { type: "shoeShuffled", cardCount: order.length });
}

/**
 * The shoe ran out mid-round: the cards from earlier rounds of this shoe go
 * to the host to shuffle, and the round pauses until they come back. With
 * every card on the table, a fresh deck goes in instead (rules.md section 2).
 */
function requestMidRoundShuffle(context: Context): void {
  const { state } = context;
  if (state.pendingShuffle !== null) {
    throw new Error("A draw ran while a shuffle was pending");
  }
  state.pendingShuffle =
    state.shoe.discards.length === 0
      ? [...DECK]
      : deckOrder(state.shoe.discards);
  state.shoe.discards = [];
  emit(context, { type: "shuffleNeeded" });
}

/** Null when the shoe is empty, after asking the host for a shuffle. */
export function drawCard(context: Context): CardName | null {
  const { shoe } = context.state;
  const card = shoe.cards[shoe.dealt];
  if (card === undefined) {
    requestMidRoundShuffle(context);
    return null;
  }
  if (!shoe.cutCardReached && shoe.dealt >= shoe.cutCardAt) {
    shoe.cutCardReached = true;
    emit(context, { type: "cutCardReached" });
  }
  shoe.dealt += 1;
  return card;
}
