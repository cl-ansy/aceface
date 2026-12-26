import { expect, it } from "vitest";
import {
  BufferGeometry,
  CompressedArrayTexture,
  Mesh,
  MeshStandardMaterial,
  RGBA_ASTC_4x4_Format,
} from "three";

import { createChipLayer } from "@/scene/common/meshes/chipLayer";
import { shadowStandIn } from "@/scene/common/meshes/testing";

const CAPACITY = 12;

it("has room for a shadow under every chip", () => {
  const texture = new CompressedArrayTexture([], 1, 1, 1, RGBA_ASTC_4x4_Format);
  const chip = new Mesh(new BufferGeometry(), new MeshStandardMaterial());

  const { chips, shadows } = createChipLayer(
    chip,
    shadowStandIn(),
    texture,
    CAPACITY,
  );

  expect([chips.layers.count, shadows.strengths.count]).toEqual([
    CAPACITY,
    CAPACITY,
  ]);
});
