/** Chip values in credits, largest first. A value's layer in chips.ktx2 is its index. */
export const CHIP_DENOMINATIONS = [
  10_000, 5000, 1000, 500, 100, 50, 25, 10, 5, 1,
] as const;
export type ChipDenomination = (typeof CHIP_DENOMINATIONS)[number];
