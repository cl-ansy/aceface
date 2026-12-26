import type { Material, Mesh } from "three";
import { Color, Vector2, Vector4 } from "three";

import type { LayoutBox, LayoutPoint } from "@/lib/rouletteSpots";
import { CHIP_DIAMETER } from "@/scene/common/meshes/chipModel";
import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";
import { LAYOUT_CHIP_SCALE } from "@/scene/roulette/pieces/layoutChips";

/** An even-money bet covers this many numbers, the most of any. */
export const MAX_LIT_BOXES = 18;
const LIT_FELT_PROGRAM_KEY = "lit-felt";
/** How far a lit box goes from its print toward white. */
const LIT_SHARE = "0.065";
/** The boxes a line can go round: a six line's numbers, or an outside bet's own box. */
export const MAX_OUTLINED_BOXES = 6;
/** The ring's inner edge, clear of the chip that stands in it. */
const RING_RADIUS = 1.2 * (CHIP_DIAMETER / 2) * LAYOUT_CHIP_SCALE;
/** `text`, from globals.css. */
const OUTLINE_COLOR = new Color("#dcd8d0");

type FeltLightUniforms = {
  /** Each box as its min x, min z, max x and max z. */
  readonly litBoxes: { readonly value: ReadonlyArray<Vector4> };
  readonly litBoxCount: { value: number };
  /** The line goes round these together, so boxes that touch have none between them. */
  readonly outlinedBoxes: { readonly value: ReadonlyArray<Vector4> };
  readonly outlinedBoxCount: { value: number };
  readonly ringCenter: { readonly value: Vector2 };
  /** To its inner edge, or 0 for no ring. */
  readonly ringRadius: { value: number };
  /** In the canvas's own pixels. */
  readonly outlinePx: { value: number };
  readonly outlineColor: { readonly value: Color };
};

export type FeltAim = {
  readonly lit: ReadonlyArray<LayoutBox>;
  readonly outlined: ReadonlyArray<LayoutBox>;
  /** Where the chip will stand. */
  readonly ring: LayoutPoint | null;
  readonly outlinePx: number;
};

/** The felt's own material, with boxes of its print that can be lit. */
export type FeltLight = {
  readonly material: Material;
  readonly uniforms: FeltLightUniforms;
  readonly light: (aim: FeltAim) => void;
};

/** Lightens the felt inside the lit boxes and draws a line inside the edge of the outlined ones and a ring round where the chip will stand, by where each point of it is on the table. */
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
uniform vec4 outlinedBoxes[ ${MAX_OUTLINED_BOXES} ];
uniform int outlinedBoxCount;
uniform vec2 ringCenter;
uniform float ringRadius;
uniform float outlinePx;
uniform vec3 outlineColor;
varying vec2 vFeltPoint;
bool isOutlined( vec2 point ) {
  for ( int i = 0; i < outlinedBoxCount; i ++ ) {
    if ( all( greaterThanEqual( point, outlinedBoxes[ i ].xy ) ) && all( lessThanEqual( point, outlinedBoxes[ i ].zw ) ) ) {
      return true;
    }
  }
  return false;
}`,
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
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "opaque_fragment",
    `#include <opaque_fragment>
vec2 lineWidth = fwidth( vFeltPoint ) * outlinePx;
if ( isOutlined( vFeltPoint ) && !(
  isOutlined( vFeltPoint + vec2( lineWidth.x, 0.0 ) ) && isOutlined( vFeltPoint - vec2( lineWidth.x, 0.0 ) ) &&
  isOutlined( vFeltPoint + vec2( 0.0, lineWidth.y ) ) && isOutlined( vFeltPoint - vec2( 0.0, lineWidth.y ) )
) ) {
  gl_FragColor.rgb = outlineColor;
}
float ringDistance = distance( vFeltPoint, ringCenter );
float ringPixel = length( vec2( dFdx( ringDistance ), dFdy( ringDistance ) ) );
if ( ringRadius > 0.0 ) {
  float pastInner = ( ringDistance - ringRadius ) / ringPixel;
  float ringShare = smoothstep( -0.5, 0.5, pastInner ) * ( 1.0 - smoothstep( -0.5, 0.5, pastInner - outlinePx ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, outlineColor, ringShare );
}`,
  );
}

/** Writes the boxes over what's there, and gives how many fit. */
function fill(
  into: ReadonlyArray<Vector4>,
  boxes: ReadonlyArray<LayoutBox>,
): number {
  for (const [index, { minX, minZ, maxX, maxZ }] of boxes.entries()) {
    into[index]?.set(minX, minZ, maxX, maxZ);
  }
  return Math.min(into.length, boxes.length);
}

export function createFeltLight(felt: Mesh): FeltLight {
  if (Array.isArray(felt.material)) {
    throw new TypeError("The roulette table's felt has more than one material");
  }
  const litBoxes = Array.from({ length: MAX_LIT_BOXES }, () => new Vector4());
  const outlinedBoxes = Array.from(
    { length: MAX_OUTLINED_BOXES },
    () => new Vector4(),
  );
  const ringCenter = new Vector2();
  const uniforms: FeltLightUniforms = {
    litBoxes: { value: litBoxes },
    litBoxCount: { value: 0 },
    outlinedBoxes: { value: outlinedBoxes },
    outlinedBoxCount: { value: 0 },
    ringCenter: { value: ringCenter },
    ringRadius: { value: 0 },
    outlinePx: { value: 0 },
    outlineColor: { value: OUTLINE_COLOR },
  };
  const material = felt.material.clone();
  material.onBeforeCompile = (shader) => {
    patchFeltLightShader(shader, uniforms);
  };
  material.customProgramCacheKey = () => LIT_FELT_PROGRAM_KEY;
  return {
    material,
    uniforms,
    light({ lit, outlined, ring, outlinePx }) {
      uniforms.litBoxCount.value = fill(litBoxes, lit);
      uniforms.outlinedBoxCount.value = fill(outlinedBoxes, outlined);
      if (ring !== null) {
        ringCenter.set(ring.x, ring.z);
      }
      uniforms.ringRadius.value = ring === null ? 0 : RING_RADIUS;
      uniforms.outlinePx.value = outlinePx;
    },
  };
}
