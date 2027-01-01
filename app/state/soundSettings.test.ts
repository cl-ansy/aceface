// @vitest-environment happy-dom
import { createStore } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { stubLocalStorage } from "@/lib/testing/fakeStorage";
import { effectsVolumeAtom, isSoundMutedAtom } from "@/state/soundSettings";

const DEFAULT_VOLUME = 80;

beforeEach(stubLocalStorage);

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A page that has just loaded, with both settings in use. */
function openPage() {
  const store = createStore();
  store.sub(isSoundMutedAtom, () => undefined);
  store.sub(effectsVolumeAtom, () => undefined);
  return store;
}

it("starts with the sound on", () => {
  expect(openPage().get(isSoundMutedAtom)).toBe(false);
});

it("is still muted after a reload", () => {
  openPage().set(isSoundMutedAtom, true);

  expect(openPage().get(isSoundMutedAtom)).toBe(true);
});

it("keeps the volume after a reload", () => {
  openPage().set(effectsVolumeAtom, 35);

  expect(openPage().get(effectsVolumeAtom)).toBe(35);
});

it.each(["", "loud", '"80"', "null", "-1", "101", "12.5"])(
  "takes a stored volume of %j as the default",
  (stored) => {
    localStorage.setItem("gambaly.effectsVolume", stored);

    expect(openPage().get(effectsVolumeAtom)).toBe(DEFAULT_VOLUME);
  },
);

it.each(["", "yes", "1", "null"])(
  "takes a stored mute of %j as the sound being on",
  (stored) => {
    localStorage.setItem("gambaly.isSoundMuted", stored);

    expect(openPage().get(isSoundMutedAtom)).toBe(false);
  },
);
