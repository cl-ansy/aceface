import type { ChipDenomination } from "@/lib/chips";

export type ChipFace = {
  readonly fill: string;
  readonly text: string;
};

const WHITE = "#ffffff";
const INK = "#2b2622";

/**
 * A bet chip's colors: its chip's body color, as CHIP_LAYERS in
 * aceface-assets' build-chips.ts bakes it, with text that reads on it. The
 * grey is a shade deeper than the chip's #7b7b7b so white text clears 4.5:1.
 */
export const CHIP_FACES: Readonly<Record<ChipDenomination, ChipFace>> = {
  1: { fill: "#e2ded4", text: INK },
  5: { fill: "#a92908", text: WHITE },
  10: { fill: "#183773", text: WHITE },
  25: { fill: "#005c29", text: WHITE },
  50: { fill: "#f36500", text: INK },
  100: { fill: "#101010", text: WHITE },
  500: { fill: "#6d2f96", text: WHITE },
  1000: { fill: "#face00", text: INK },
  5000: { fill: "#814d25", text: WHITE },
  10_000: { fill: "#757575", text: WHITE },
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
