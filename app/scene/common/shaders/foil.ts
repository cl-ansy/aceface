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
  // How bright the art is where foil starts and where it's solid. The baked
  // lattice peaks at 0.27, so a brighter one would start turning to foil.
  const float FOIL_FROM = 0.3;
  const float FOIL_FULL = 0.6;
  const float FOIL_METALNESS = 0.6;
  const float FOIL_ROUGHNESS = 0.28;
  const float GLINT_SHARPNESS = 24.0;
  const vec3 LUMINANCE = vec3( 0.2126, 0.7152, 0.0722 );
  vec2 inset = min( vArrayMapUv, 1.0 - vArrayMapUv );
  float foil = step( WHITE_MARGIN, min( inset.x, inset.y ) )
    * smoothstep( FOIL_FROM, FOIL_FULL, dot( diffuseColor.rgb, LUMINANCE ) );
  vec3 view = normalize( vFoilView );
  float phase = dot( vArrayMapUv, vec2( 0.45, 0.7 ) ) + dot( view.xz, vec2( 1.6, 2.2 ) );
  vec3 gold = ${vec3(FOIL_BASE)} + ${vec3(FOIL_SWING)} * cos( PI2 * ( phase + ${vec3(FOIL_SHIFT)} ) );
  float band = dot( vArrayMapUv, vec2( 0.5, 0.35 ) ) - dot( view.xz, vec2( 1.8, 1.1 ) );
  float glint = pow( max( 0.0, 0.5 + 0.5 * cos( PI2 * band ) ), GLINT_SHARPNESS );
  diffuseColor.rgb = mix( diffuseColor.rgb, gold * 0.6, foil );
  metalnessFactor = mix( metalnessFactor, FOIL_METALNESS, foil );
  roughnessFactor = mix( roughnessFactor, FOIL_ROUGHNESS, foil );
  totalEmissiveRadiance += foil * ( gold * 0.14 + ( gold * 0.5 + 0.5 ) * glint * 0.6 );
}`,
  );
}
