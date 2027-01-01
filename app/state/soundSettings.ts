import { atom } from "jotai";
import { atomWithStorage, createJSONStorage } from "jotai/utils";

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

/** What this browser keeps, and the default in place of what isn't valid. Jotai catches neither a blocked nor a full storage, nor checks what another tab sends. */
function browserStorage<Value>(isValid: (value: unknown) => value is Value) {
  const storage = createJSONStorage<unknown>();
  return {
    getItem(key: string, initialValue: Value): Value {
      try {
        const value = storage.getItem(key, initialValue);
        return isValid(value) ? value : initialValue;
      } catch {
        return initialValue;
      }
    },
    setItem(key: string, value: Value): void {
      try {
        storage.setItem(key, value);
      } catch {
        // Blocked, or full.
      }
    },
    removeItem(key: string): void {
      try {
        storage.removeItem(key);
      } catch {
        // Blocked, so it was never set.
      }
    },
    subscribe: (
      key: string,
      callback: (value: Value) => void,
      initialValue: Value,
    ) =>
      storage.subscribe?.(
        key,
        (value) => callback(isValid(value) ? value : initialValue),
        initialValue,
      ),
  };
}

/** Whether this browser plays no sound at all. */
export const isSoundMutedAtom = atomWithStorage(
  "gambaly.isSoundMuted",
  false,
  browserStorage(isBoolean),
);

/** A whole number from 0 to 100, kept while muted. */
export const effectsVolumeAtom = atomWithStorage(
  "gambaly.effectsVolume",
  DEFAULT_EFFECTS_VOLUME,
  browserStorage(isVolume),
);

/** What the effects are multiplied by. It's squared, since loudness isn't heard linearly. */
export const effectsGainAtom = atom((get) =>
  get(isSoundMutedAtom) ? 0 : (get(effectsVolumeAtom) / MAX_VOLUME) ** 2,
);
