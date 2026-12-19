import { DECK } from "@game/cards";

export const CARD_BACK = "Back";
export const CARD_NAMES: ReadonlyArray<string> = [...DECK, CARD_BACK];

const CARD_TEXTURE_DIR = "/assets/cards";

export function cardTexturePath(name: string): string {
  return `${CARD_TEXTURE_DIR}/${name}.ktx2`;
}
