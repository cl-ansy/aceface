import type { CardName } from "@game/cards";
import { DECK } from "@game/cards";
import { HIDDEN_CARD } from "@game/blackjack/view";

export const CARD_BACK = "Back";
export type CardTextureName = CardName | typeof CARD_BACK;
export const CARD_NAMES: ReadonlyArray<CardTextureName> = [...DECK, CARD_BACK];

// A card's layer in the card texture array: DECK order, then the back.
export const BACK_LAYER = DECK.length;

export function cardLayerIndex(
  card: CardTextureName | typeof HIDDEN_CARD,
): number {
  return card === CARD_BACK || card === HIDDEN_CARD
    ? BACK_LAYER
    : DECK.indexOf(card);
}

export const CARD_WIDTH = 0.79;
export const CARD_LENGTH = 1.1;
export const CARD_THICKNESS = 0.003;

const CARD_TEXTURE_DIR = "/assets/cards";

export function cardTexturePath(name: CardTextureName): string {
  return `${CARD_TEXTURE_DIR}/${name}.ktx2`;
}
