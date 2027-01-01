import type { CardName } from "@aceface/engine";
import { DECK } from "@aceface/engine";
import { MAX_DECK_COUNT, HIDDEN_CARD } from "@aceface/engine/blackjack";

import { assetPath } from "@/lib/assets";

export const CARD_BACK = "Back";
export type CardTextureName = CardName | typeof CARD_BACK;
export const CARD_NAMES: ReadonlyArray<CardTextureName> = [...DECK, CARD_BACK];

/** Every card of the largest shoe, plus the shoe marker. */
export const CARD_CAPACITY = DECK.length * MAX_DECK_COUNT + 1;

// A card's layer in the card texture array: DECK order, then the back.
export const BACK_LAYER = DECK.length;

export function cardLayerIndex(
  card: CardTextureName | typeof HIDDEN_CARD,
): number {
  return card === CARD_BACK || card === HIDDEN_CARD
    ? BACK_LAYER
    : DECK.indexOf(card);
}

/** The card art's size in pixels, every layer alike; `cards.ktx2`'s header holds it. */
export const CARD_ART_WIDTH = 256;
export const CARD_ART_HEIGHT = 360;
export const CARD_WIDTH = 0.79;
/** As long as the art, so the face isn't stretched. */
export const CARD_LENGTH = (CARD_WIDTH * CARD_ART_HEIGHT) / CARD_ART_WIDTH;
export const CARD_THICKNESS = 0.003;
/** How far the card model's middle rises over its long edges, as a card a dealer turns over sideways bows across its width. */
export const CARD_BOW = 0.02;

/** Every card face and the back, one layer each in CARD_NAMES order. */
export const CARD_TEXTURE_PATH = assetPath("cards/cards.ktx2");
