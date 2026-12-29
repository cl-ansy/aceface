import type { CompressedArrayTexture, Material } from "three";

import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";

export const ARRAY_MAP_UNIFORM = "arrayMap";

/** Which layer a material samples: a per-instance attribute's, or one for every instance. */
export type ArrayMapLayer =
  { readonly attribute: string } | { readonly fixed: number };

/** Lists on a material the array its patched shader samples, which nothing else could find to upload before the first draw. */
export function listArrayMap(
  material: Material,
  texture: CompressedArrayTexture,
): void {
  material.userData[ARRAY_MAP_UNIFORM] = texture;
}

/** Takes a material's base colour from a layer of a texture array. */
export function patchArrayMapShader(
  shader: ShaderSource,
  texture: CompressedArrayTexture,
  layer: ArrayMapLayer,
): void {
  const attribute = "attribute" in layer ? layer.attribute : null;
  const layerDeclarations =
    attribute === null ? "" : "flat varying float vArrayMapLayer;\n";
  const sampledLayer =
    "fixed" in layer ? layer.fixed.toFixed(1) : "vArrayMapLayer";
  shader.uniforms[ARRAY_MAP_UNIFORM] = { value: texture };
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "common",
    `#include <common>
${attribute === null ? "" : `attribute float ${attribute};\n`}${layerDeclarations}varying vec2 vArrayMapUv;`,
  );
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "uv_vertex",
    `#include <uv_vertex>
vArrayMapUv = uv;${attribute === null ? "" : `\nvArrayMapLayer = ${attribute};`}`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "common",
    `#include <common>
uniform sampler2DArray ${ARRAY_MAP_UNIFORM};
${layerDeclarations}varying vec2 vArrayMapUv;`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "map_fragment",
    `diffuseColor *= texture( ${ARRAY_MAP_UNIFORM}, vec3( vArrayMapUv, ${sampledLayer} ) );`,
  );
}
