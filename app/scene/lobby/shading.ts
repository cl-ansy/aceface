import { Color } from "three";

/**
 * How near the camera is to a table, from 0 in the lobby to 1 at a seat. What
 * moves the camera writes it before anything's drawn, and everything that dims
 * at a seat reads it, the shaders as this one uniform.
 */
export const nearness = { value: 0 };

/** A colour as it is on screen, for a shader that writes straight to it. */
export function screenColor(hex: string): Color {
  return new Color(hex).convertLinearToSRGB();
}
