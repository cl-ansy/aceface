import { Color } from "three";

import type { ShaderSource } from "@/scene/common/shaders/shaderSource";
import { replaceChunk } from "@/scene/common/shaders/shaderSource";

/**
 * Two colours in place of a base colour map, told apart by the map. All three
 * are GLSL expressions that can read `texel`, the map's colour in linear light.
 */
export type TwoTone = {
  readonly base: string;
  readonly ink: string;
  /** How much of a point is ink, from 0 to 1. */
  readonly mask: string;
};

/**
 * The felt's print. The felt has no red in it at all, and its white, red and
 * yellow print all have plenty. The dealer rule is printed in black, which
 * looks the same as the felt's own dark edges, so it's left out.
 */
export const FELT_PRINT_MASK = "smoothstep( 0.04, 0.16, texel.r )";

/** The stool's steel, against its red leather. */
export const STOOL_FRAME_MASK = "smoothstep( 0.1, 0.35, texel.g )";

/** A colour as GLSL, in linear light. */
export function glslColor(color: string): string {
  const channels = new Color(color).toArray();
  return `vec3( ${channels.map((channel) => channel.toFixed(5)).join(", ")} )`;
}

/** Colours a material that has a `map` in two tones. */
export function patchTwoToneShader(
  shader: ShaderSource,
  { base, ink, mask }: TwoTone,
): void {
  shader.fragmentShader = replaceChunk(
    shader.fragmentShader,
    "map_fragment",
    `vec3 texel = texture2D( map, vMapUv ).rgb;
diffuseColor.rgb = mix( ${base}, ${ink}, ${mask} );`,
  );
}

/** For customProgramCacheKey, since the colours are written into the shader. */
export function twoToneKey({ base, ink, mask }: TwoTone): string {
  return `two-tone|${base}|${ink}|${mask}`;
}
