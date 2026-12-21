export const TABLE_MODEL_PATH = "/assets/models/Blackjack.glb";

/** The table's body and its felt. */
export const TABLE_MESHES: ReadonlyArray<string> = ["Table", "TableFelt"];
export const STOOL_MESH = "BarStool";
export const CHIP_MESH = "Chip";
/** The chip's rim alone, for the rack's chips that stand face to face. */
export const FLOAT_CHIP_MESH = "FloatChip";
/** The playing card: its face, back and edge, three primitives of one mesh. */
export const CARD_MESH = "Card";
export const TABLE_MODEL_MESHES: ReadonlyArray<string> = [
  ...TABLE_MESHES,
  STOOL_MESH,
  CHIP_MESH,
  FLOAT_CHIP_MESH,
  CARD_MESH,
];
