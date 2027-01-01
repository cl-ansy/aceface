import { atom } from "jotai";
import {
  atomWithStorage,
  createJSONStorage,
  unstable_withStorageValidator as withStorageValidator,
} from "jotai/utils";

export const MAX_VOLUME = 100;
const DEFAULT_EFFECTS_VOLUME = 80;

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isVolume(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_VOLUME
  );
}

/** Whether this browser plays no sound at all. */
export const isSoundMutedAtom = atomWithStorage(
  "gambaly.isSoundMuted",
  false,
  withStorageValidator(isBoolean)(createJSONStorage<unknown>()),
);

/** A whole number from 0 to 100, kept while muted. */
export const effectsVolumeAtom = atomWithStorage(
  "gambaly.effectsVolume",
  DEFAULT_EFFECTS_VOLUME,
  withStorageValidator(isVolume)(createJSONStorage<unknown>()),
);

/** What the effects are multiplied by. It's squared, since loudness isn't heard linearly. */
export const effectsGainAtom = atom((get) =>
  get(isSoundMutedAtom) ? 0 : (get(effectsVolumeAtom) / MAX_VOLUME) ** 2,
);
