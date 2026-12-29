import type { CompressedArrayTexture, Material, Mesh } from "three";
import { InstancedBufferAttribute, InstancedMesh, Matrix4 } from "three";

import {
  listArrayMap,
  patchArrayMapShader,
} from "@/scene/common/shaders/arrayMap";
import type { ShaderSource } from "@/scene/common/shaders/shaderSource";

export const CHIP_LAYER_ATTRIBUTE = "chipLayer";
const CHIP_PROGRAM_KEY = "chip";

/** What draws chips: a matrix and a texture layer per instance. */
export type ChipInstances = {
  readonly mesh: InstancedMesh;
  readonly layers: InstancedBufferAttribute;
  /** The chip node's transform, which holds meshopt's dequantization. */
  readonly nodeMatrix: Matrix4;
};

/** Samples the chip's base colour from the instance's layer of the texture array. */
export function patchChipShader(
  shader: ShaderSource,
  texture: CompressedArrayTexture,
): void {
  patchArrayMapShader(shader, texture, { attribute: CHIP_LAYER_ATTRIBUTE });
}

/** A copy of the model's chip material that takes its base colour from `texture`. */
export function createChipMaterial(
  chip: Mesh,
  texture: CompressedArrayTexture,
): Material {
  const model = chip.material;
  if (Array.isArray(model) || !("isMeshStandardMaterial" in model)) {
    throw new TypeError("The table model's chip has no standard material");
  }
  const material = model.clone();
  listArrayMap(material, texture);
  material.onBeforeCompile = (shader) => {
    patchChipShader(shader, texture);
  };
  material.customProgramCacheKey = () => CHIP_PROGRAM_KEY;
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
): ChipInstances {
  const geometry = chip.geometry.clone();
  const layers = new InstancedBufferAttribute(new Float32Array(capacity), 1);
  geometry.setAttribute(CHIP_LAYER_ATTRIBUTE, layers);
  const mesh = new InstancedMesh(
    geometry,
    createChipMaterial(chip, texture),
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
