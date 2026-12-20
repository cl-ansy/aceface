import type { ChipDenomination } from "@/scene/blackjack/chips";

export type ChipFace = {
  readonly fill: string;
  readonly text: string;
};

const WHITE = "#ffffff";
const INK = "#2b2622";

/**
 * A bet chip's colors: its chip's body color, sampled from the middle of its
 * top face in chips.ktx2, with text that reads on it.
 */
export const CHIP_FACES: Readonly<Record<ChipDenomination, ChipFace>> = {
  1: { fill: "#aea8a0", text: INK },
  5: { fill: "#8b2717", text: WHITE },
  10: { fill: "#172e5d", text: WHITE },
  25: { fill: "#094c26", text: WHITE },
  50: { fill: "#0b0b0b", text: WHITE },
};
