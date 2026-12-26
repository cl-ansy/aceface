import {
  BufferGeometry,
  Color,
  CompressedArrayTexture,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  RGBA_ASTC_4x4_Format,
  Vector3,
} from "three";
import { expect, it } from "vitest";

import { SEAT_COLORS } from "@/lib/seatColors";
import { createFeltShadows } from "@/scene/common/meshes/feltShadow";
import { shadowStandIn } from "@/scene/common/meshes/testing";
import {
  createPlayerChips,
  writeChipShadows,
  writePlayerChips,
} from "@/scene/roulette/pieces/chipInstances";
import type { LayoutChip } from "@/scene/roulette/pieces/layoutChips";

const CHIPS: ReadonlyArray<LayoutChip> = [
  { seat: 2, spotId: "17", x: 1, y: 2, z: 3, isLowest: true },
  { seat: 7, spotId: "17", x: 1.5, y: 2.5, z: 3.5, isLowest: false },
];

function playerChips() {
  const texture = new CompressedArrayTexture([], 1, 1, 1, RGBA_ASTC_4x4_Format);
  const chip = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
  const mesh = createPlayerChips(chip, texture);
  writePlayerChips(mesh, new Matrix4(), CHIPS);
  return mesh;
}

it("draws a chip for each on the layout", () => {
  expect(playerChips().count).toBe(CHIPS.length);
});

it("stands each chip in its place", () => {
  const matrix = new Matrix4();
  playerChips().getMatrixAt(1, matrix);

  const [x = 0, y = 0, z = 0] = new Vector3()
    .setFromMatrixPosition(matrix)
    .toArray();
  expect([x, y, z]).toEqual([1.5, 2.5, 3.5]);
});

it("gives each chip its seat's color", () => {
  const color = new Color();
  playerChips().getColorAt(1, color);

  expect(`#${color.getHexString()}`).toBe(SEAT_COLORS[7]);
});

it("puts a shadow only under the lowest chip of a stack", () => {
  const shadows = createFeltShadows(shadowStandIn(), CHIPS.length);

  writeChipShadows(shadows, CHIPS);

  expect(shadows.mesh.count).toBe(1);
});
