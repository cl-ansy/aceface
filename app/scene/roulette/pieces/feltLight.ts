import type { Material, Mesh } from "three";
import { Vector4 } from "three";

import type { LayoutBox } from "@/lib/rouletteSpots";
import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";

/** An even-money bet covers this many numbers, the most of any. */
export const MAX_LIT_BOXES = 18;
const LIT_FELT_PROGRAM_KEY = "lit-felt";
/** How far a lit box goes from its print toward white. */
const LIT_SHARE = "0.13";

type FeltLightUniforms = {
  /** Each box as its min x, min z, max x and max z. */
  readonly litBoxes: { readonly value: ReadonlyArray<Vector4> };
  readonly litBoxCount: { value: number };
};

/** The felt's own material, with boxes of its print that can be lit. */
export type FeltLight = {
  readonly material: Material;
  readonly uniforms: FeltLightUniforms;
  readonly light: (boxes: ReadonlyArray<LayoutBox>) => void;
};

/** Lightens the felt inside the lit boxes, by where each point of it is on the table. */
export function patchFeltLightShader(
  shader: ShaderSource,
  uniforms: FeltLightUniforms,
): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "common",
    `#include <common>
varying vec2 vFeltPoint;`,
  );
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "begin_vertex",
    `#include <begin_vertex>
vFeltPoint = ( modelMatrix * vec4( position, 1.0 ) ).xz;`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "common",
    `#include <common>
uniform vec4 litBoxes[ ${MAX_LIT_BOXES} ];
uniform int litBoxCount;
varying vec2 vFeltPoint;`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "map_fragment",
    `#include <map_fragment>
for ( int i = 0; i < litBoxCount; i ++ ) {
  if ( all( greaterThan( vFeltPoint, litBoxes[ i ].xy ) ) && all( lessThan( vFeltPoint, litBoxes[ i ].zw ) ) ) {
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 1.0 ), ${LIT_SHARE} );
  }
}`,
  );
}

export function createFeltLight(felt: Mesh): FeltLight {
  if (Array.isArray(felt.material)) {
    throw new TypeError("The roulette table's felt has more than one material");
  }
  const litBoxes = Array.from({ length: MAX_LIT_BOXES }, () => new Vector4());
  const uniforms: FeltLightUniforms = {
    litBoxes: { value: litBoxes },
    litBoxCount: { value: 0 },
  };
  const material = felt.material.clone();
  material.onBeforeCompile = (shader) => {
    patchFeltLightShader(shader, uniforms);
  };
  material.customProgramCacheKey = () => LIT_FELT_PROGRAM_KEY;
  return {
    material,
    uniforms,
    light(boxes) {
      uniforms.litBoxCount.value = Math.min(boxes.length, MAX_LIT_BOXES);
      for (const [index, { minX, minZ, maxX, maxZ }] of boxes.entries()) {
        litBoxes[index]?.set(minX, minZ, maxX, maxZ);
      }
    },
  };
}
