import { DECK } from "../cards.ts";
import type { CardName } from "../cards.ts";
import { emit } from "./draft.ts";
import type { Context } from "./draft.ts";
import type { Hand, TableState } from "./state.ts";

export function shuffleRejection(state: TableState): "wrongPhase" | null {
  return state.pendingShuffle === null ? "wrongPhase" : null;
}

function deckOrder(cards: Hand): Hand {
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

/** The next card from the shoe. */
export function drawCard(context: Context): CardName {
  const { shoe } = context.state;
  const card = shoe.cards[shoe.dealt];
  if (card === undefined) {
    throw new Error("The shoe is empty");
  }
  shoe.dealt += 1;
  return card;
}
