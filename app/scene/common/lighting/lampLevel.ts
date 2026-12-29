import { MathUtils } from "three";
import { atom } from "jotai";

import { ROOM } from "@/lib/room";

/**
 * How near the camera is to a table, from 0 in the lobby to 1 at a seat. What
 * moves the camera writes it before anything's drawn.
 */
export const nearness = { value: 0 };

export const DEFAULT_LAMP_BRIGHTNESS = 1;
/** How many times as bright as designed every lamp is, set from the Dev panel. */
export const lampBrightnessAtom = atom(DEFAULT_LAMP_BRIGHTNESS);

export function levelAt(brightness: number, near: number): number {
  const { lobby, seat } = ROOM.lamp.level;
  return brightness * MathUtils.lerp(lobby, seat, near);
}

/**
 * How bright the lamps are, where 1 is a seat's light. They're the room's only
 * light, so everything drawn is multiplied by this one number, the shaders by
 * this object as their uniform. `LampLevel` writes it each frame.
 */
export const lampLevel = { value: levelAt(DEFAULT_LAMP_BRIGHTNESS, 0) };
