import type { ChipDenomination } from "@/scene/blackjack/chips";

export type ChipFace = {
  readonly fill: string;
  readonly text: string;
};

const WHITE = "#ffffff";
const INK = "#2b2622";

/**
 * A bet chip's colors: its chip's body color, sampled from the middle of its
 * top face in chips.ktx2, with text that reads on it. The orange is a shade
 * deeper than the chip's #c85a14 so white text clears 4.5:1.
 */
export const CHIP_FACES: Readonly<Record<ChipDenomination, ChipFace>> = {
  1: { fill: "#aea8a0", text: INK },
  5: { fill: "#8b2717", text: WHITE },
  10: { fill: "#172e5d", text: WHITE },
  25: { fill: "#094c26", text: WHITE },
  50: { fill: "#be5513", text: WHITE },
  100: { fill: "#0b0b0b", text: WHITE },
  500: { fill: "#5a2a7a", text: WHITE },
  1000: { fill: "#d2b01e", text: INK },
  5000: { fill: "#6a4226", text: WHITE },
  10_000: { fill: "#686868", text: WHITE },
};

const THOUSAND = 1000;

/** A bet chip's label: 1,000 and up as 1K, 5K and 10K, since "10,000" doesn't fit a 48 px chip. */
export function chipLabel(credits: ChipDenomination): string {
  return credits >= THOUSAND ? `${credits / THOUSAND}K` : String(credits);
}

/** A bet chip button's accessible name, built on its label so the name holds the text it shows. */
export function chipButtonName(
  credits: ChipDenomination,
  count: number,
): string {
  const label = chipLabel(credits);
  return count === 0 ? `Add ${label}` : `Add ${label}, ${count} in the bet`;
}
