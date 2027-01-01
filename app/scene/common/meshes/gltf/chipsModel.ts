import { assetPath } from "@/lib/assets";

export const CHIPS_MODEL_PATH = assetPath("models/Chips.glb");

export const CHIP_MESH = "Chip";
/** The chip's rim alone, for the rack's chips that stand face to face. */
export const FLOAT_CHIP_MESH = "FloatChip";
/** A plane under a resting chip with its contact shadow, baked from the chip. */
export const CHIP_SHADOW_MESH = "ChipShadow";
export const CHIPS_MODEL_MESHES: ReadonlyArray<string> = [
  CHIP_MESH,
  FLOAT_CHIP_MESH,
  CHIP_SHADOW_MESH,
];
