import { describe, expect, it } from "vitest";

import glbDataUrl from "/public/assets/models/Chips.glb?inline";
import { CHIPS_MODEL_MESHES } from "@/scene/common/meshes/gltf/chipsModel";
import { readGltfJson } from "@/scene/common/meshes/gltf/testing";

describe("Chips.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", () => {
    const meshNodes = readGltfJson(glbDataUrl)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...CHIPS_MODEL_MESHES].toSorted());
  });
});
