import { describe, expect, it } from "vitest";

import { readAsset } from "@/lib/testing/readAsset";
import {
  CHIPS_MODEL_MESHES,
  CHIPS_MODEL_PATH,
} from "@/scene/common/meshes/gltf/chipsModel";
import { readGltfJson } from "@/scene/common/meshes/gltf/testing";

describe("Chips.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", async () => {
    const meshNodes = readGltfJson(await readAsset(CHIPS_MODEL_PATH))
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...CHIPS_MODEL_MESHES].toSorted());
  });
});
