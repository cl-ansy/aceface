import type { ChipDenomination } from "@/scene/blackjack/chips";

export type ChipFace = {
  readonly fill: string;
  readonly text: string;
};

const WHITE = "#ffffff";
const INK = "#2b2622";

/**
 * A bet chip's colors: its chip's body color from the chip art
 * (Chip_BaseColor in Blackjack.glb), with text that reads on it. The red is
 * a shade deeper than the art's #f4343c so white text clears 4.5:1.
 */
export const CHIP_FACES: Readonly<Record<ChipDenomination, ChipFace>> = {
  1: { fill: "#d4d4c4", text: INK },
  5: { fill: "#c8242c", text: WHITE },
  10: { fill: "#047c54", text: WHITE },
  25: { fill: "#2c4c6c", text: WHITE },
  50: { fill: "#141414", text: WHITE },
};
