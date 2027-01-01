import { expect, it } from "vitest";
import { z } from "zod";

import { readAsset } from "@/lib/testing/readAsset";
import { readGlbJson } from "@/scene/common/meshes/gltf/testing";
import { LOW_MODEL_PATHS, lowMeshes } from "@/scene/lobby/lobbyModels";

import { GAME_NAMES } from "../../../apiContract.ts";

const MODELS = GAME_NAMES.map((game) => ({
  path: LOW_MODEL_PATHS[game],
  meshes: lowMeshes(game),
}));

const nodesSchema = z.object({
  nodes: z.array(z.object({ name: z.string(), mesh: z.number().optional() })),
});

it.each(MODELS)(
  "$path has a mesh node for exactly the meshes the scene uses",
  async ({ path, meshes }) => {
    const meshNodes = readGlbJson(await readAsset(path), nodesSchema)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...meshes].toSorted());
  },
);
