import type { AssetPath } from "@/lib/assets";
import { assetPath } from "@/lib/assets";
import { STOOL_MESH } from "@/scene/common/meshes/gltf/tableModel";
import { ROOM_MODEL_PATH } from "@/scene/common/room/roomModel";

import type { GameName } from "../../../apiContract.ts";

/** The low-detail tables, each drawn from one unlit map with its light baked in. */
export const LOW_MODEL_PATHS: Readonly<Record<GameName, AssetPath>> = {
  blackjack: assetPath("models/low-tables/BlackjackLowBaked1024.glb"),
  roulette: assetPath("models/low-tables/RouletteLowBaked1024.glb"),
};

/** What the lobby loads, whatever tables it has. */
export const LOBBY_ASSETS: ReadonlyArray<AssetPath> = [
  ROOM_MODEL_PATH,
  ...Object.values(LOW_MODEL_PATHS),
];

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
    LOW_EDGE_MESHES[game],
  ];
}
