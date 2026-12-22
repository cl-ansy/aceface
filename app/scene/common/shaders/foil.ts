import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";

type Rgb = readonly [number, number, number];

/**
 * The foil's colour as it turns, base + swing * cos(2π(phase + shift)), in
 * linear light: https://iquilezles.org/articles/palettes/. It stays gold,
 * since a red diamond on a card reads as the suit.
 */
const FOIL_BASE: Rgb = [0.92, 0.64, 0.2];
const FOIL_SWING: Rgb = [0.08, 0.2, 0.13];
const FOIL_SHIFT: Rgb = [0, 0.08, 0.14];

export function foilColour(phase: number): Rgb {
  const channel = (index: 0 | 1 | 2) =>
    FOIL_BASE[index] +
    FOIL_SWING[index] * Math.cos(2 * Math.PI * (phase + FOIL_SHIFT[index]));
  return [channel(0), channel(1), channel(2)];
}

function vec3(values: Rgb): string {
  return `vec3( ${values.map((value) => value.toFixed(3)).join(", ")} )`;
}

/**
 * Prints the card back's ivory mark in gold foil. The mark is the only
 * bright art inside the white margin, so its own brightness is the mask. The
 * colour and glint follow the camera's direction in the card's own frame, so
 * they shift as a card slides, turns or is orbited, and hold still when
 * nothing moves. Goes on after patchArrayMapShader, whose vArrayMapUv it
 * reads.
 */
export function patchFoilShader(shader: ShaderSource): void {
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
  const float WHITE_MARGIN = 0.07;
  const vec3 LUMINANCE = vec3( 0.2126, 0.7152, 0.0722 );
  vec2 inset = min( vArrayMapUv, 1.0 - vArrayMapUv );
  float foil = step( WHITE_MARGIN, min( inset.x, inset.y ) )
    * smoothstep( 0.3, 0.6, dot( diffuseColor.rgb, LUMINANCE ) );
  vec3 view = normalize( vFoilView );
  float phase = dot( vArrayMapUv, vec2( 0.45, 0.7 ) ) + dot( view.xz, vec2( 1.6, 2.2 ) );
  vec3 gold = ${vec3(FOIL_BASE)} + ${vec3(FOIL_SWING)} * cos( PI2 * ( phase + ${vec3(FOIL_SHIFT)} ) );
  float band = dot( vArrayMapUv, vec2( 0.5, 0.35 ) ) - dot( view.xz, vec2( 1.8, 1.1 ) );
  float glint = pow( 0.5 + 0.5 * cos( PI2 * band ), 24.0 );
  diffuseColor.rgb = mix( diffuseColor.rgb, gold * 0.6, foil );
  metalnessFactor = mix( metalnessFactor, 0.6, foil );
  roughnessFactor = mix( roughnessFactor, 0.28, foil );
  totalEmissiveRadiance += foil * ( gold * 0.14 + ( gold * 0.5 + 0.5 ) * glint * 0.6 );
}`,
  );
}
