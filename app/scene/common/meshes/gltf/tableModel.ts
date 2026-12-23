export const TABLE_MODEL_PATH = "/assets/models/Blackjack.glb";

/** The table's material zones, a mesh each with a material of its own. */
export const TABLE_MESHES: ReadonlyArray<string> = [
  "TableRail",
  "TableArmrest",
  "TableMetal",
  "TableTray",
  "TableBase",
  "TableFelt",
];
export const STOOL_MESH = "BarStool";
export const CHIP_MESH = "Chip";
/** The chip's rim alone, for the rack's chips that stand face to face. */
export const FLOAT_CHIP_MESH = "FloatChip";
/** A plane under a resting chip with its contact shadow, baked from the chip. */
export const CHIP_SHADOW_MESH = "ChipShadow";
/**
 * The playing card, flat: its face, back and edge, three primitives of one
 * mesh, each with one morph target that bows it across its width.
 */
export const CARD_MESH = "Card";
/** A plane under a resting card with its contact shadow, baked from the bowed card. */
export const CARD_SHADOW_MESH = "CardShadow";
/** The dealer's peek mirror: its block and its glass, two primitives of one mesh. */
export const PEEK_MIRROR_MESH = "PeekMirror";
export const TABLE_MODEL_MESHES: ReadonlyArray<string> = [
  ...TABLE_MESHES,
  STOOL_MESH,
  CHIP_MESH,
  FLOAT_CHIP_MESH,
  CHIP_SHADOW_MESH,
  CARD_MESH,
  CARD_SHADOW_MESH,
  PEEK_MIRROR_MESH,
];
