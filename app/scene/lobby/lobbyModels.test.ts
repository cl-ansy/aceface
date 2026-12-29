import { expect, it } from "vitest";
import { z } from "zod";

import { readGlbJson } from "@/scene/common/meshes/gltf/testing";
import { LOW_MODEL_PATHS, lowMeshes } from "@/scene/lobby/lobbyModels";

import { GAME_NAMES } from "../../../apiContract.ts";

const FILES = import.meta.glob<string>(
  "/public/assets/models/low-tables/*.glb",
  { query: "?inline", import: "default", eager: true },
);

/** Discs of light the lobby no longer draws, in the files until they're next built. */
const UNUSED = new Set(["BlackjackPool", "RoulettePool"]);

const MODELS = GAME_NAMES.map((game) => ({
  path: LOW_MODEL_PATHS[game],
  meshes: lowMeshes(game),
}));

const nodesSchema = z.object({
  nodes: z.array(z.object({ name: z.string(), mesh: z.number().optional() })),
});

it.each(MODELS)(
  "$path has a mesh node for exactly the meshes the scene uses",
  ({ path, meshes }) => {
    const meshNodes = readGlbJson(FILES[`/public${path}`] ?? "", nodesSchema)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name)
      .filter((name) => !UNUSED.has(name));

    expect(meshNodes.toSorted()).toEqual([...meshes].toSorted());
  },
);
