import { SUITS } from "@game/cards";
import type { CardName, Suit } from "@game/cards";
import { BLACKJACK_TOTAL, handValue } from "@game/blackjack/hand";
import { HIDDEN_CARD } from "@game/blackjack/view";
import type { ClientCard } from "@game/blackjack/view";

const SUIT_SYMBOLS: Readonly<Record<Suit, string>> = {
  H: "♥",
  S: "♠",
  C: "♣",
  D: "♦",
};

const TEN_RANK = "T";

/** "J♦" for DJ, "10♣" for CT, and "?" for a face-down card. */
export function cardLabel(card: ClientCard): string {
  if (card === HIDDEN_CARD) {
    return "?";
  }
  const suit = SUITS.find((symbol) => card.startsWith(symbol));
  const rank = card.slice(1);
  if (suit === undefined) {
    throw new Error(`No suit in ${card}`);
  }
  return `${rank === TEN_RANK ? "10" : rank}${SUIT_SYMBOLS[suit]}`;
}

/** The total over the face-up cards, in words where a number misleads. */
export function totalLabel(
  cards: ReadonlyArray<ClientCard>,
  isNatural: boolean,
): string {
  const faceUp = cards.filter((card): card is CardName => card !== HIDDEN_CARD);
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
