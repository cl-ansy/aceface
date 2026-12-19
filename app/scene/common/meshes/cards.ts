import type { CardName } from "@game/cards";
import { DECK } from "@game/cards";

export const CARD_BACK = "Back";
export type CardTextureName = CardName | typeof CARD_BACK;
export const CARD_NAMES: ReadonlyArray<CardTextureName> = [...DECK, CARD_BACK];

const CARD_TEXTURE_DIR = "/assets/cards";

export function cardTexturePath(name: CardTextureName): string {
  return `${CARD_TEXTURE_DIR}/${name}.ktx2`;
}
