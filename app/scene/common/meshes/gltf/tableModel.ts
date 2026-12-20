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
export const TABLE_MODEL_MESHES: ReadonlyArray<string> = [
  ...TABLE_MESHES.old,
  ...TABLE_MESHES.new,
  STOOL_MESH,
  CHIP_MESH,
];
