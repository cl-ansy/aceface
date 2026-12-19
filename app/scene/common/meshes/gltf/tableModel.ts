export const TABLE_MODEL_PATH = "/assets/models/Blackjack.glb";

export const TABLE_MESH = "BlackjackTable";
export const STOOL_MESH = "BarStool";
export const CHIP_MESHES: ReadonlyArray<string> = [
  "Chip1",
  "Chip5",
  "Chip10",
  "Chip25",
  "Chip50",
];
export const TABLE_MODEL_MESHES: ReadonlyArray<string> = [
  TABLE_MESH,
  STOOL_MESH,
  ...CHIP_MESHES,
];
