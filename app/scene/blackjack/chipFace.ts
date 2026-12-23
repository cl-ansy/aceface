import type { ChipDenomination } from "@/lib/chips";

/** Each value's body color in the bar, from globals.css. */
export const CHIP_COLORS: Readonly<Record<ChipDenomination, string>> = {
  1: "var(--color-chip-1)",
  5: "var(--color-chip-5)",
  10: "var(--color-chip-10)",
  25: "var(--color-chip-25)",
  50: "var(--color-chip-50)",
  100: "var(--color-chip-100)",
  500: "var(--color-chip-500)",
  1000: "var(--color-chip-1k)",
  5000: "var(--color-chip-5k)",
  10_000: "var(--color-chip-10k)",
};

const THOUSAND = 1000;

/** A bet chip's label: 1,000 and up as 1K, 5K and 10K, since "10,000" doesn't fit a chip. */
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
