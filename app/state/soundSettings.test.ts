// @vitest-environment happy-dom
import { createStore } from "jotai";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";

import { blockLocalStorage, stubLocalStorage } from "@/lib/testing/fakeStorage";
import { effectsVolumeAtom, isSoundMutedAtom } from "@/state/soundSettings";

const DEFAULT_VOLUME = 80;

beforeEach(stubLocalStorage);

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.resetModules();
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

it("starts with the defaults while storage is blocked", () => {
  blockLocalStorage();

  expect(openPage().get(effectsVolumeAtom)).toBe(DEFAULT_VOLUME);
});

it("still changes a setting while storage is blocked", () => {
  blockLocalStorage();
  const store = openPage();

  store.set(isSoundMutedAtom, true);

  expect(store.get(isSoundMutedAtom)).toBe(true);
});

/** A page with the browser's own storage, and what another tab's write to it does. */
async function openPageWithTabs() {
  vi.unstubAllGlobals();
  // Jotai listens to other tabs only if there was a window as the module loaded.
  vi.resetModules();
  const { effectsVolumeAtom: volumeAtom } =
    await import("@/state/soundSettings");
  const store = createStore();
  store.sub(volumeAtom, () => undefined);
  return {
    volume: () => store.get(volumeAtom),
    writeInOtherTab: (newValue: string) =>
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "gambaly.effectsVolume",
          newValue,
          storageArea: localStorage,
        }),
      ),
  };
}

it("follows a volume set in another tab", async () => {
  const { volume, writeInOtherTab } = await openPageWithTabs();

  writeInOtherTab("35");

  expect(volume()).toBe(35);
});

it.each(['"loud"', "101", "null"])(
  "takes a volume of %s from another tab as the default",
  async (newValue) => {
    const { volume, writeInOtherTab } = await openPageWithTabs();
    writeInOtherTab("35");

    writeInOtherTab(newValue);

    expect(volume()).toBe(DEFAULT_VOLUME);
  },
);
