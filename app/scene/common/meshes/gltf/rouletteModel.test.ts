import { describe, expect, it } from "vitest";
import { z } from "zod";

import { readAsset } from "@/lib/testing/readAsset";
import {
  ROULETTE_MESHES,
  ROULETTE_MODEL_PATH,
} from "@/scene/common/meshes/gltf/rouletteModel";
import { readGlbJson } from "@/scene/common/meshes/gltf/testing";

const nodesSchema = z.object({
  nodes: z.array(z.object({ name: z.string(), mesh: z.number().optional() })),
});

describe("Roulette.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", async () => {
    const meshNodes = readGlbJson(
      await readAsset(ROULETTE_MODEL_PATH),
      nodesSchema,
    )
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...ROULETTE_MESHES].toSorted());
  });
});
