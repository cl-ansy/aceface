import { describe, expect, it } from "vitest";
import { z } from "zod";

import glbDataUrl from "/public/assets/models/Roulette.glb?inline";
import { ROULETTE_MESHES } from "@/scene/common/meshes/gltf/rouletteModel";
import { readGlbJson } from "@/scene/common/meshes/gltf/testing";

const nodesSchema = z.object({
  nodes: z.array(z.object({ name: z.string(), mesh: z.number().optional() })),
});

describe("Roulette.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", () => {
    const meshNodes = readGlbJson(glbDataUrl, nodesSchema)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...ROULETTE_MESHES].toSorted());
  });
});
