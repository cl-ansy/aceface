import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import { STOOL_MESH } from "@/scene/common/meshes/gltf/tableModel";

import type { GameName } from "../../../apiContract.ts";

export const LOBBY_MODEL_PATH = "/assets/models/Lobby.glb";
/** A bay's floor, for one table. */
export const LOBBY_BAY_MESH = "LobbyBay";
/** A bay's outer wall. */
export const LOBBY_WALL_MESH = "LobbyWall";
export const LOBBY_CEILING_MESH = "LobbyCeiling";
export const LOBBY_BAR_END_MESH = "LobbyBarEnd";
export const LOBBY_SIGN_MESH = "LobbySign";
export const LOBBY_ENTRY_END_MESH = "LobbyEntryEnd";
/** The lamp over a table, on the table's own origin. */
export const LOBBY_LAMP_MESH = "LobbyLamp";
export const LOBBY_MESHES: ReadonlyArray<string> = [
  LOBBY_BAY_MESH,
  LOBBY_WALL_MESH,
  LOBBY_CEILING_MESH,
  LOBBY_BAR_END_MESH,
  LOBBY_SIGN_MESH,
  LOBBY_ENTRY_END_MESH,
  LOBBY_LAMP_MESH,
];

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
/** A plane on the carpet with the table's shadow, which stays under the full table too. */
export const LOW_SHADOW_MESHES: Readonly<Record<GameName, string>> = {
  blackjack: "BlackjackShadow",
  roulette: "RouletteShadow",
};
/** A disc on the carpet with the light of the table's lamp, which stays under the full table too. */
export const LOW_POOL_MESHES: Readonly<Record<GameName, string>> = {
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
    LOW_POOL_MESHES[game],
    LOW_EDGE_MESHES[game],
  ];
}
