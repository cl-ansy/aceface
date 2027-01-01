// @vitest-environment happy-dom
import { createStore } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { bindSound } from "@/audio/bindSound";
import { stubLocalStorage } from "@/lib/testing/fakeStorage";
import { pageVisibleAtom } from "@/state/pageVisibility";
import { effectsVolumeAtom, isSoundMutedAtom } from "@/state/soundSettings";

const player = {
  resume: vi.fn<() => void>(),
  suspend: vi.fn<() => void>(),
  setEffectsGain: vi.fn<(gain: number) => void>(),
};

let unbind = () => {};

beforeEach(() => {
  stubLocalStorage();
  vi.resetAllMocks();
});

afterEach(() => {
  unbind();
  vi.unstubAllGlobals();
});

function openPage() {
  const store = createStore();
  const win = new EventTarget();
  unbind = bindSound(store, win, player);
  return {
    store,
    gesture: (type: string, pointerType = "mouse") =>
      win.dispatchEvent(
        type === "keydown"
          ? new Event(type)
          : new PointerEvent(type, { pointerType }),
      ),
  };
}

it("starts no sound before a gesture", () => {
  const { store } = openPage();

  store.set(pageVisibleAtom, false);
  store.set(pageVisibleAtom, true);

  expect(player.resume).not.toHaveBeenCalled();
});

it.each(["pointerdown", "pointerup", "keydown"])(
  "starts the sound on a %s",
  (type) => {
    openPage().gesture(type);

    expect(player.resume).toHaveBeenCalledTimes(1);
  },
);

it.each(["touch", "pen"])(
  "waits for a %s to end before it starts the sound",
  (pointerType) => {
    const { gesture } = openPage();

    gesture("pointerdown", pointerType);

    expect(player.resume).not.toHaveBeenCalled();
  },
);

it("starts the sound as a touch ends", () => {
  const { gesture } = openPage();
  gesture("pointerdown", "touch");

  gesture("pointerup", "touch");

  expect(player.resume).toHaveBeenCalledTimes(1);
});

it("suspends the sound while the page is hidden", () => {
  const { store, gesture } = openPage();
  gesture("keydown");

  store.set(pageVisibleAtom, false);

  expect(player.suspend).toHaveBeenCalledTimes(1);
});

it("brings the sound back with the page", () => {
  const { store, gesture } = openPage();
  gesture("keydown");
  store.set(pageVisibleAtom, false);
  player.resume.mockClear();

  store.set(pageVisibleAtom, true);

  expect(player.resume).toHaveBeenCalledTimes(1);
});

it("starts no sound on a gesture while the page is hidden", () => {
  const { store, gesture } = openPage();
  store.set(pageVisibleAtom, false);

  gesture("keydown");

  expect(player.resume).not.toHaveBeenCalled();
});

it("plays at the volume kept from the last visit", () => {
  localStorage.setItem("gambaly.effectsVolume", "50");

  openPage();

  expect(player.setEffectsGain).toHaveBeenLastCalledWith(0.25);
});

it("plays nothing once it's muted", () => {
  const { store } = openPage();

  store.set(isSoundMutedAtom, true);

  expect(player.setEffectsGain).toHaveBeenLastCalledWith(0);
});

it("puts the volume back once it's unmuted", () => {
  const { store } = openPage();
  store.set(effectsVolumeAtom, 50);
  store.set(isSoundMutedAtom, true);

  store.set(isSoundMutedAtom, false);

  expect(player.setEffectsGain).toHaveBeenLastCalledWith(0.25);
});

it("stops listening once it's unbound", () => {
  const { gesture } = openPage();
  unbind();

  gesture("keydown");

  expect(player.resume).not.toHaveBeenCalled();
});
