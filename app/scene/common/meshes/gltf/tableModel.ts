export const TABLE_MODEL_PATH = "/assets/models/Blackjack.glb";

import type { TableChoice } from "@/lib/table";

/** Each table's meshes: the old table is one, the new one its body and its felt. */
export const TABLE_MESHES: Readonly<
  Record<TableChoice, ReadonlyArray<string>>
> = {
  old: ["BlackjackTable"],
  new: ["Table", "TableFelt"],
};
export const STOOL_MESH = "BarStool";
export const CHIP_MESH = "Chip";
/** The chip's rim alone, for the rack's chips that stand face to face. */
export const FLOAT_CHIP_MESH = "FloatChip";
/** The playing card: its face, back and edge, three primitives of one mesh. */
export const CARD_MESH = "Card";
export const TABLE_MODEL_MESHES: ReadonlyArray<string> = [
  ...TABLE_MESHES.old,
  ...TABLE_MESHES.new,
  STOOL_MESH,
  CHIP_MESH,
  FLOAT_CHIP_MESH,
  CARD_MESH,
];
