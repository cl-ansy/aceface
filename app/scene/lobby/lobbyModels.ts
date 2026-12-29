import type { AssetPath } from "@/scene/common/loaders/loadingProgress";
import { ROULETTE_MESHES } from "@/scene/common/meshes/gltf/rouletteModel";
import {
  STOOL_MESH,
  TABLE_MESHES,
} from "@/scene/common/meshes/gltf/tableModel";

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

/**
 * The low-detail tables to pick from: the full table's materials on 512 px
 * maps, a flat colour per zone, or one unlit map with its light baked in.
 */
export const LOW_KINDS = ["512", "flat", "baked512", "baked1024"] as const;
export type LowKind = (typeof LOW_KINDS)[number];

export const LOW_MODEL_PATHS: Readonly<
  Record<GameName, Readonly<Record<LowKind, AssetPath>>>
> = {
  blackjack: {
    "512": "/assets/models/low-tables/BlackjackLow512.glb",
    flat: "/assets/models/low-tables/BlackjackLowFlat.glb",
    baked512: "/assets/models/low-tables/BlackjackLowBaked512.glb",
    baked1024: "/assets/models/low-tables/BlackjackLowBaked1024.glb",
  },
  roulette: {
    "512": "/assets/models/low-tables/RouletteLow512.glb",
    flat: "/assets/models/low-tables/RouletteLowFlat.glb",
    baked512: "/assets/models/low-tables/RouletteLowBaked512.glb",
    baked1024: "/assets/models/low-tables/RouletteLowBaked1024.glb",
  },
};

/** The whole table as one mesh, which the 512 kind keeps in the full table's zones. */
export const LOW_TABLE_MESHES: Readonly<Record<GameName, string>> = {
  blackjack: "BlackjackLow",
  roulette: "RouletteLow",
};
/** A plane on the carpet with the table's shadow, which stays under the full table too. */
export const LOW_SHADOW_MESHES: Readonly<Record<GameName, string>> = {
  blackjack: "BlackjackShadow",
  roulette: "RouletteShadow",
};

/** The nodes a kind's file has. */
export function lowMeshes(
  game: GameName,
  kind: LowKind,
): ReadonlyArray<string> {
  const stools = game === "blackjack" ? [STOOL_MESH] : [];
  const zones = game === "blackjack" ? TABLE_MESHES : ROULETTE_MESHES;
  const table = kind === "512" ? zones : [LOW_TABLE_MESHES[game]];
  return [...table, ...stools, LOW_SHADOW_MESHES[game]];
}

/** Whether a kind needs the lamp over each table, where a baked one brings its light. */
export function isLit(kind: LowKind): boolean {
  return kind === "512" || kind === "flat";
}
