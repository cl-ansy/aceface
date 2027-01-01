import { assetPath } from "@/lib/assets";
import { CHIP_DENOMINATIONS } from "@/lib/chips";
import type { ChipDenomination } from "@/lib/chips";

/** Every chip's size, which Chips.glb's chip must match. A chip's origin is its base. */
export const CHIP_DIAMETER = 0.39;
export const CHIP_THICKNESS = 0.035;
/** Every value's body colour, one layer each in CHIP_DENOMINATIONS order. */
export const CHIP_TEXTURE_PATH = assetPath("chips/chips.ktx2");

/** The denomination a chip layer draws. */
export function chipDenomination(layer: number): ChipDenomination {
  const denomination = CHIP_DENOMINATIONS[layer];
  if (denomination === undefined) {
    throw new Error(`No chip denomination has layer ${layer}`);
  }
  return denomination;
}

/** A chip's layer in chips.ktx2. */
export function chipLayerIndex(denomination: ChipDenomination): number {
  return CHIP_DENOMINATIONS.indexOf(denomination);
}
