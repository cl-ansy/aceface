import type { Material, Mesh, MeshStandardMaterial } from "three";
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
} from "three";

import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";

export const SHADOW_STRENGTH_ATTRIBUTE = "shadowStrength";
const SHADOW_PROGRAM_KEY = "felt-shadow";

/**
 * A piece's contact shadow lies this far over TABLE.feltY, under a resting
 * card's lowest point. The felt itself stands 0.00052 over it, since the
 * measure is rounded.
 */
export const FELT_SHADOW_LIFT = 0.0008;

/** Contact shadows on the felt: a matrix and a strength per slot. */
export type FeltShadows = {
  readonly mesh: InstancedMesh;
  readonly strengths: InstancedBufferAttribute;
  /** The shadow node's transform, which holds meshopt's dequantization. */
  readonly nodeMatrix: Matrix4;
};

/** Fades each instance's shadow by its strength. */
export function patchFeltShadowShader(shader: ShaderSource): void {
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "common",
    `#include <common>
attribute float ${SHADOW_STRENGTH_ATTRIBUTE};
varying float vShadowStrength;`,
  );
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "begin_vertex",
    `#include <begin_vertex>
vShadowStrength = ${SHADOW_STRENGTH_ATTRIBUTE};`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "common",
    `#include <common>
varying float vShadowStrength;`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "map_fragment",
    `#include <map_fragment>
diffuseColor.a *= vShadowStrength;`,
  );
}

function isStandardMaterial(
  material: Material,
): material is MeshStandardMaterial {
  return (
    "isMeshStandardMaterial" in material &&
    material.isMeshStandardMaterial === true
  );
}

/** The shadow model's decal, unlit. It lies a lift over the felt, never offset, which would draw it over a bowed card's ends. */
function createFeltShadowMaterial(shadow: Mesh): MeshBasicMaterial {
  const source = Array.isArray(shadow.material)
    ? shadow.material[0]
    : shadow.material;
  const map =
    source !== undefined && isStandardMaterial(source) ? source.map : null;
  if (map === null) {
    throw new Error(`The shadow model ${shadow.name} has no shadow texture`);
  }
  const material = new MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
  });
  material.onBeforeCompile = patchFeltShadowShader;
  material.customProgramCacheKey = () => SHADOW_PROGRAM_KEY;
  return material;
}

/** Room for `capacity` of the shadow model's decals, none drawn yet. */
export function createFeltShadows(shadow: Mesh, capacity: number): FeltShadows {
  const geometry = shadow.geometry.clone();
  const strengths = new InstancedBufferAttribute(
    new Float32Array(capacity),
    1,
  ).setUsage(DynamicDrawUsage);
  geometry.setAttribute(SHADOW_STRENGTH_ATTRIBUTE, strengths);
  const mesh = new InstancedMesh(
    geometry,
    createFeltShadowMaterial(shadow),
    capacity,
  );
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  const nodeMatrix = new Matrix4().compose(
    shadow.position,
    shadow.quaternion,
    shadow.scale,
  );
  return { mesh, strengths, nodeMatrix };
}

export function disposeFeltShadows({ mesh }: FeltShadows): void {
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material)
    ? mesh.material
    : [mesh.material];
  for (const material of materials) {
    material.dispose();
  }
  mesh.dispose();
}
