import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import { STOOL_MESH } from "@/scene/common/meshes/gltf/tableModel";

import type { GameName } from "../../../apiContract.ts";

/** The low-detail tables, each drawn from one unlit map with its light baked in. */
export const LOW_MODEL_PATHS: Readonly<Record<GameName, AssetPath>> = {
  blackjack: "/assets/models/low-tables/BlackjackLowBaked1024.glb",
  roulette: "/assets/models/low-tables/RouletteLowBaked1024.glb",
};

/** The whole table as one mesh. */
export const LOW_TABLE_MESHES: Readonly<Record<GameName, string>> = {
  blackjack: "BlackjackLow",
  roulette: "RouletteLow",
};
/** A plane on the floor with the table's shadow, which stays under the full table too. */
export const LOW_SHADOW_MESHES: Readonly<Record<GameName, string>> = {
  blackjack: "BlackjackShadow",
  roulette: "RouletteShadow",
};
/** A disc on the floor, drawn as the round the table stands on, which stays under the full table too. Its map, a pool of light, isn't used. */
export const LOW_ROUND_MESHES: Readonly<Record<GameName, string>> = {
  blackjack: "BlackjackPool",
  roulette: "RoulettePool",
};
/** A line of light round the table under its rail. */
export const LOW_EDGE_MESHES: Readonly<Record<GameName, string>> = {
  blackjack: "BlackjackEdge",
  roulette: "RouletteEdge",
};

/** The nodes a low table's file has. */
export function lowMeshes(game: GameName): ReadonlyArray<string> {
  const stools = game === "blackjack" ? [STOOL_MESH] : [];
  return [
    LOW_TABLE_MESHES[game],
    ...stools,
    LOW_SHADOW_MESHES[game],
    LOW_ROUND_MESHES[game],
    LOW_EDGE_MESHES[game],
  ];
}
