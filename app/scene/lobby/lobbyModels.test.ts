import { expect, it } from "vitest";
import { z } from "zod";

import { readGlbJson } from "@/scene/common/meshes/gltf/testing";
import {
  LOBBY_MESHES,
  LOBBY_MODEL_PATH,
  LOW_KINDS,
  LOW_MODEL_PATHS,
  lowMeshes,
} from "@/scene/lobby/lobbyModels";

import { GAME_NAMES } from "../../../apiContract.ts";

const FILES = import.meta.glob<string>(
  ["/public/assets/models/Lobby.glb", "/public/assets/models/low-tables/*.glb"],
  { query: "?inline", import: "default", eager: true },
);

const MODELS = [
  { path: LOBBY_MODEL_PATH, meshes: LOBBY_MESHES },
  ...GAME_NAMES.flatMap((game) =>
    LOW_KINDS.map((kind) => ({
      path: LOW_MODEL_PATHS[game][kind],
      meshes: lowMeshes(game, kind),
    })),
  ),
];

const nodesSchema = z.object({
  nodes: z.array(z.object({ name: z.string(), mesh: z.number().optional() })),
});

it.each(MODELS)(
  "$path has a mesh node for exactly the meshes the scene uses",
  ({ path, meshes }) => {
    const meshNodes = readGlbJson(FILES[`/public${path}`] ?? "", nodesSchema)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...meshes].toSorted());
  },
);
