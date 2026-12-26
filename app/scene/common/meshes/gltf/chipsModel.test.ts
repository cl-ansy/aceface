import { describe, expect, it } from "vitest";

import glbDataUrl from "/public/assets/models/Chips.glb?inline";
import { CHIP_DIAMETER, CHIP_THICKNESS } from "@/scene/common/meshes/chipModel";
import {
  CHIP_MESH,
  CHIP_SHADOW_MESH,
  CHIPS_MODEL_MESHES,
  FLOAT_CHIP_MESH,
} from "@/scene/common/meshes/gltf/chipsModel";
import {
  meshSize,
  readGltfJson,
  toTenthMillimetre,
} from "@/scene/common/meshes/gltf/testing";

// The chip's 32 sides, a quad each.
const FLOAT_CHIP_TRIANGLES = 64;

describe("Chips.glb", () => {
  it("has a mesh node for exactly the meshes the scene uses", () => {
    const meshNodes = readGltfJson(glbDataUrl)
      .nodes.filter((node) => node.mesh !== undefined)
      .map((node) => node.name);

    expect(meshNodes.toSorted()).toEqual([...CHIPS_MODEL_MESHES].toSorted());
  });

  it("has a chip CHIP_DIAMETER across", () => {
    const [width = 0, , depth = 0] = meshSize(
      readGltfJson(glbDataUrl),
      CHIP_MESH,
    );

    expect(toTenthMillimetre(Math.max(width, depth))).toBe(CHIP_DIAMETER);
  });

  it("has a chip CHIP_THICKNESS thick", () => {
    const [, height = 0] = meshSize(readGltfJson(glbDataUrl), CHIP_MESH);

    expect(toTenthMillimetre(height)).toBe(CHIP_THICKNESS);
  });

  it("has a chip shadow wider than the chip", () => {
    const [width = 0, , depth = 0] = meshSize(
      readGltfJson(glbDataUrl),
      CHIP_SHADOW_MESH,
    );

    expect(Math.min(width, depth)).toBeGreaterThan(CHIP_DIAMETER);
  });

  it("has a float chip of the chip's rim alone", () => {
    const gltf = readGltfJson(glbDataUrl);
    const node = gltf.nodes.find((each) => each.name === FLOAT_CHIP_MESH);
    const indices = gltf.meshes[node?.mesh ?? -1]?.primitives[0]?.indices ?? -1;

    expect((gltf.accessors[indices]?.count ?? 0) / 3).toBe(
      FLOAT_CHIP_TRIANGLES,
    );
  });
});
