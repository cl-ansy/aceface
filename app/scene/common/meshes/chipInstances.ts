import type { CompressedArrayTexture, Material, Mesh } from "three";
import { InstancedBufferAttribute, InstancedMesh, Matrix4 } from "three";

import {
  listArrayMap,
  patchArrayMapShader,
} from "@/scene/common/shaders/arrayMap";
import type { Foil } from "@/scene/common/shaders/foil";
import { patchFoilShader } from "@/scene/common/shaders/foil";
import type { ShaderSource } from "@/scene/common/shaders/shaderSource";

export const CHIP_LAYER_ATTRIBUTE = "chipLayer";
const CHIP_PROGRAM_KEY = "chip";
const NO_GLOW_PROGRAM_KEY = "chip-no-glow";

/**
 * The mark is the only gold on a chip's white badge, so within the badge how
 * yellow the art is masks it. Its glint stays gold, since a white one would
 * erase the mark from the badge.
 */
export const CHIP_FOIL: Foil = {
  mask: `  // Each face is a disc of the bake, side by side in its top half.
  const float FACE_RADIUS = 0.24;
  // Inside the badge's edge, in chip radii, so a yellow chip's own colour
  // isn't foil.
  const float BADGE_INSIDE = 0.48;
  const float ART_SCALE = 0.6;
  // The white's yellowness is 0.14 and the printed gold's 0.96.
  const float FOIL_FROM = 0.45;
  const float FOIL_FULL = 0.75;
  vec2 face = ( vArrayMapUv - vec2( vArrayMapUv.x < 0.5 ? 0.25 : 0.75, 0.25 ) ) / FACE_RADIUS;
  vec2 art = face * ART_SCALE;
  float yellowness = ( diffuseColor.r - diffuseColor.b ) / max( diffuseColor.r, 0.001 );
  float foil = step( length( face ), BADGE_INSIDE ) * smoothstep( FOIL_FROM, FOIL_FULL, yellowness );`,
  base: [0.52, 0.31, 0.04],
  swing: [0.14, 0.11, 0.03],
  glow: 0.05,
  glintWhiteness: 0,
  glintSharpness: 14,
};

/** What draws chips: a matrix and a texture layer per instance. */
export type ChipInstances = {
  readonly mesh: InstancedMesh;
  readonly layers: InstancedBufferAttribute;
  /** The chip node's transform, which holds meshopt's dequantization. */
  readonly nodeMatrix: Matrix4;
};

/** Samples the chip's base colour from the instance's layer of the texture array, its mark in foil, which glows a little unless told not to. */
export function patchChipShader(
  shader: ShaderSource,
  texture: CompressedArrayTexture,
  isGlowing = true,
): void {
  patchArrayMapShader(shader, texture, { attribute: CHIP_LAYER_ATTRIBUTE });
  patchFoilShader(shader, CHIP_FOIL, isGlowing);
}

/** A copy of the model's chip material that takes its base colour from `texture`. */
export function createChipMaterial(
  chip: Mesh,
  texture: CompressedArrayTexture,
  isGlowing = true,
): Material {
  const model = chip.material;
  if (Array.isArray(model) || !("isMeshStandardMaterial" in model)) {
    throw new TypeError("The table model's chip has no standard material");
  }
  const material = model.clone();
  listArrayMap(material, texture);
  material.onBeforeCompile = (shader) => {
    patchChipShader(shader, texture, isGlowing);
  };
  const key = isGlowing ? CHIP_PROGRAM_KEY : NO_GLOW_PROGRAM_KEY;
  material.customProgramCacheKey = () => key;
  return material;
}

/**
 * Room for `capacity` chips of any value. The geometry is the model's,
 * copied, since each set of instances carries its own layer attribute.
 */
export function createChipInstances(
  chip: Mesh,
  texture: CompressedArrayTexture,
  capacity: number,
  isGlowing = true,
): ChipInstances {
  const geometry = chip.geometry.clone();
  const layers = new InstancedBufferAttribute(new Float32Array(capacity), 1);
  geometry.setAttribute(CHIP_LAYER_ATTRIBUTE, layers);
  const mesh = new InstancedMesh(
    geometry,
    createChipMaterial(chip, texture, isGlowing),
    capacity,
  );
  const nodeMatrix = new Matrix4().compose(
    chip.position,
    chip.quaternion,
    chip.scale,
  );
  return { mesh, layers, nodeMatrix };
}

export function disposeChipInstances({ mesh }: ChipInstances): void {
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material)
    ? mesh.material
    : [mesh.material];
  for (const material of materials) {
    material.dispose();
  }
  mesh.dispose();
}
