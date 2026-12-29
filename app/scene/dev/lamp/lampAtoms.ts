import { atom } from "jotai";

import type { LampLight } from "@/scene/dev/lamp/lamp";

export type LampView = "seat" | "close" | "orbit";
/** Whether the pieces that slide over the felt do, stop where they are, or aren't there. */
export type Motion = "moving" | "paused" | "none";
export type LightTiming = {
  readonly light: LampLight;
  readonly frameMs: number;
};

export const lampLightAtom = atom<LampLight>("today");
export const lampViewAtom = atom<LampView>("seat");
export const motionAtom = atom<Motion>("moving");
/** Set to have the scene time the light it shows, which puts it back. */
export const isTimingAtom = atom(false);
export const timingsAtom = atom<ReadonlyArray<LightTiming>>([]);
