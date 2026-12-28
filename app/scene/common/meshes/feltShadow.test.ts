import { describe, expect, it } from "vitest";
import { Mesh, MeshStandardMaterial, PlaneGeometry } from "three";

import { createFeltShadows } from "@/scene/common/meshes/feltShadow";

const CAPACITY = 12;

describe("createFeltShadows", () => {
  it("throws for a shadow model with no texture", () => {
    const untextured = new Mesh(
      new PlaneGeometry(),
      new MeshStandardMaterial(),
    );

    expect(() => createFeltShadows(untextured, CAPACITY)).toThrow(
      /no shadow texture/,
    );
  });
});
