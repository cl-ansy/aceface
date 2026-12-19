import type { CardName } from "@game/cards";
import { BLACKJACK_TOTAL, handValue } from "@game/blackjack/hand";
import { HIDDEN_CARD } from "@game/blackjack/view";
import type { ClientCard } from "@game/blackjack/view";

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
