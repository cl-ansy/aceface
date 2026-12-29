import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";

type Rgb = readonly [number, number, number];

/**
 * How far apart the channels turn, which keeps every foil gold rather than
 * red, since a red diamond on a card reads as the suit.
 */
export const FOIL_SHIFT: Rgb = [0, 0.08, 0.14];

/**
 * The card backs' gold as it turns, base + swing * cos(2π(phase + shift)), in
 * linear light: https://iquilezles.org/articles/palettes/. The lobby's floor
 * has it too.
 */
export const CARD_BACK_GOLD: { readonly base: Rgb; readonly swing: Rgb } = {
  base: [0.92, 0.64, 0.2],
  swing: [0.08, 0.2, 0.13],
};

/** A foil print: where it lies on its art, and its gold. */
export type Foil = {
  /**
   * GLSL that declares `vec2 art`, the place on the print, and `float foil`,
   * how much of it is foil, from `vArrayMapUv` and `diffuseColor`.
   */
  readonly mask: string;
  /** The gold as it turns, as `CARD_BACK_GOLD` has it. */
  readonly base: Rgb;
  readonly swing: Rgb;
  /** The share of the gold that shows with no light on it. */
  readonly glow: number;
  /** How far the glint goes from gold to white. */
  readonly glintWhiteness: number;
  readonly glintSharpness: number;
};

function vec3(values: Rgb): string {
  return `vec3( ${values.map((value) => value.toFixed(3)).join(", ")} )`;
}

/** The gold's own light, and a glint that sweeps across it. */
function foilGlow(foil: Foil): string {
  return `  float band = dot( art, vec2( 0.5, 0.35 ) ) - dot( view.xz, vec2( 1.8, 1.1 ) );
  float glint = pow( max( 0.0, 0.5 + 0.5 * cos( PI2 * band ) ), ${foil.glintSharpness.toFixed(1)} );
  totalEmissiveRadiance += foil * ( gold * ${foil.glow.toFixed(3)} + mix( gold, vec3( 1.0 ), ${foil.glintWhiteness.toFixed(3)} ) * glint * 0.6 );`;
}

/**
 * Prints part of an instance's art in gold foil. The colour and glint follow
 * the camera's direction in the piece's own frame, so they shift as it
 * slides, turns or is orbited, and hold still when nothing moves. Goes on
 * after patchArrayMapShader, whose vArrayMapUv the mask reads. Without
 * `isGlowing` the gold shows only what light falls on it.
 */
export function patchFoilShader(
  shader: ShaderSource,
  foil: Foil,
  isGlowing = true,
): void {
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "common",
    `#include <common>
varying vec3 vFoilView;`,
  );
  shader.vertexShader = replaceChunk(
    shader.vertexShader,
    "begin_vertex",
    `#include <begin_vertex>
mat4 foilModel = modelMatrix;
#ifdef USE_INSTANCING
foilModel = modelMatrix * instanceMatrix;
#endif
vFoilView = ( cameraPosition - ( foilModel * vec4( position, 1.0 ) ).xyz ) * mat3( foilModel );`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "common",
    `#include <common>
varying vec3 vFoilView;`,
  );
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "emissivemap_fragment",
    `#include <emissivemap_fragment>
{
  const float FOIL_METALNESS = 0.6;
  const float FOIL_ROUGHNESS = 0.28;
${foil.mask}
  vec3 view = normalize( vFoilView );
  float phase = dot( art, vec2( 0.45, 0.7 ) ) + dot( view.xz, vec2( 1.6, 2.2 ) );
  vec3 gold = ${vec3(foil.base)} + ${vec3(foil.swing)} * cos( PI2 * ( phase + ${vec3(FOIL_SHIFT)} ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, gold * 0.6, foil );
  metalnessFactor = mix( metalnessFactor, FOIL_METALNESS, foil );
  roughnessFactor = mix( roughnessFactor, FOIL_ROUGHNESS, foil );
${isGlowing ? foilGlow(foil) : ""}
}`,
  );
}
