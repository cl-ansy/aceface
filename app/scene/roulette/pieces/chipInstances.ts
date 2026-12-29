import type { CompressedArrayTexture, Material, Mesh } from "three";
import { Color, InstancedMesh, Matrix4 } from "three";

import { SEAT_COUNT, SPOTS } from "@aceface/engine/roulette";

import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { SEAT_COLORS } from "@/lib/seatColors";
import { chipLayerIndex } from "@/scene/common/meshes/chipModel";
import type { FeltShadows } from "@/scene/common/meshes/feltShadow";
import { FELT_SHADOW_LIFT } from "@/scene/common/meshes/feltShadow";
import {
  listArrayMap,
  patchArrayMapShader,
} from "@/scene/common/shaders/arrayMap";
import { LAYOUT_CHIP_SCALE } from "@/scene/roulette/pieces/layoutChips";
import type { LayoutChip } from "@/scene/roulette/pieces/layoutChips";

/** Every player with a chip on every spot. */
export const LAYOUT_CHIP_CAPACITY = SEAT_COUNT * SPOTS.length;
const PLAYER_CHIP_PROGRAM_KEY = "player-chip";
/** The palest value's art, which takes a seat's color best. */
const WHITE_LAYER = chipLayerIndex(1);

const matrix = new Matrix4();
const color = new Color();

/** The model's chip in one flat layer of the art, for each instance's color to tint. It has no foil, whose mask would take a yellow chip for gold. */
function createPlayerChipMaterial(
  chip: Mesh,
  texture: CompressedArrayTexture,
): Material {
  if (Array.isArray(chip.material)) {
    throw new TypeError("The chip model has more than one material");
  }
  const material = chip.material.clone();
  listArrayMap(material, texture);
  material.onBeforeCompile = (shader) => {
    patchArrayMapShader(shader, texture, { fixed: WHITE_LAYER });
  };
  material.customProgramCacheKey = () => PLAYER_CHIP_PROGRAM_KEY;
  return material;
}

/** Room for every chip the layout can hold, none drawn yet. */
export function createPlayerChips(
  chip: Mesh,
  texture: CompressedArrayTexture,
): InstancedMesh {
  const mesh = new InstancedMesh(
    chip.geometry,
    createPlayerChipMaterial(chip, texture),
    LAYOUT_CHIP_CAPACITY,
  );
  mesh.count = 0;
  // Its bounds are worked out once, from wherever the first chips stood.
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // Before the first draw, since the shader is compiled with or without it.
  mesh.setColorAt(0, color.set(SEAT_COLORS[1]));
  return mesh;
}

function setPlace(
  mesh: InstancedMesh,
  index: number,
  { x, z }: LayoutChip,
  y: number,
  nodeMatrix: Matrix4,
): void {
  matrix
    .makeScale(LAYOUT_CHIP_SCALE, LAYOUT_CHIP_SCALE, LAYOUT_CHIP_SCALE)
    .setPosition(x, y, z)
    .multiply(nodeMatrix);
  mesh.setMatrixAt(index, matrix);
}

export function writePlayerChips(
  mesh: InstancedMesh,
  nodeMatrix: Matrix4,
  chips: ReadonlyArray<LayoutChip>,
): void {
  for (const [index, chip] of chips.entries()) {
    setPlace(mesh, index, chip, chip.y, nodeMatrix);
    mesh.setColorAt(index, color.set(SEAT_COLORS[chip.seat]));
  }
  mesh.count = chips.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor !== null) {
    mesh.instanceColor.needsUpdate = true;
  }
}

/** A contact shadow under each stack's lowest chip. */
export function writeChipShadows(
  { mesh, strengths, nodeMatrix }: FeltShadows,
  chips: ReadonlyArray<LayoutChip>,
): void {
  const lowest = chips.filter(({ isLowest }) => isLowest);
  const y = ROULETTE_TABLE.felt.y + FELT_SHADOW_LIFT;
  for (const [index, chip] of lowest.entries()) {
    setPlace(mesh, index, chip, y, nodeMatrix);
    strengths.setX(index, 1);
  }
  mesh.count = lowest.length;
  mesh.instanceMatrix.needsUpdate = true;
  strengths.needsUpdate = true;
}
