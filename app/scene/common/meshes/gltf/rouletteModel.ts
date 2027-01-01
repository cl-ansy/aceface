import { assetPath } from "@/lib/assets";

export const ROULETTE_MODEL_PATH = assetPath("models/Roulette.glb");

/** The felt, whose lit numbers need a mesh of their own. */
export const ROULETTE_FELT_MESH = "RouletteFelt";
/** The table's material zones, a mesh each with a material of its own. */
export const ROULETTE_TABLE_MESHES: ReadonlyArray<string> = [
  "RouletteWood",
  "RouletteArmrest",
  "RouletteMetal",
  "RoulettePosts",
  ROULETTE_FELT_MESH,
];
/** The still bowl, placed with the table. */
export const ROULETTE_BOWL_MESH = "RouletteBowl";
/** The spinning wheel and its turret, standing on its origin about its axis. */
export const ROULETTE_WHEEL_MESH = "RouletteWheel";
/** The ball, centred on its origin. */
export const ROULETTE_BALL_MESH = "RouletteBall";
export const ROULETTE_MESHES: ReadonlyArray<string> = [
  ...ROULETTE_TABLE_MESHES,
  ROULETTE_BOWL_MESH,
  ROULETTE_WHEEL_MESH,
  ROULETTE_BALL_MESH,
];
