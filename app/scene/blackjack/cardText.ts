import type { CardName } from "@aceface/engine";
import {
  BLACKJACK_TOTAL,
  handValue,
  HIDDEN_CARD,
  isTwoCardTwentyOne,
} from "@aceface/engine/blackjack";
import type { ClientCard } from "@aceface/engine/blackjack";

function faceUpCards(
  cards: ReadonlyArray<ClientCard>,
): ReadonlyArray<CardName> {
  return cards.filter((card): card is CardName => card !== HIDDEN_CARD);
}

/** The total over the face-up cards, in words where a number misleads. */
export function totalLabel(
  cards: ReadonlyArray<ClientCard>,
  isNatural: boolean,
): string {
  const faceUp = faceUpCards(cards);
  if (faceUp.length === 0) {
    return "";
  }
  if (isNatural) {
    return "blackjack";
  }
  const { total, soft } = handValue(faceUp);
  if (total > BLACKJACK_TOTAL) {
    return "bust";
  }
  return soft ? `soft ${total}` : String(total);
}

/** The dealer's total, a blackjack only once both cards are face up. */
export function dealerLabel(cards: ReadonlyArray<ClientCard>): string {
  const faceUp = faceUpCards(cards);
  const isNatural =
    faceUp.length === cards.length && isTwoCardTwentyOne(faceUp);
  return totalLabel(cards, isNatural);
}
