// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { stubLocalStorage } from "@/lib/testing/fakeStorage";
import { useTableShortcuts } from "@/scene/blackjack/bar/useTableShortcuts";
import { SettingsDialog } from "@/scene/common/panels/SettingsDialog";
import { useRouletteShortcuts } from "@/scene/roulette/hud/useRouletteShortcuts";
import { effectsVolumeAtom, isSoundMutedAtom } from "@/state/soundSettings";

beforeEach(stubLocalStorage);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const noKeys = () => undefined;

function TableKeys({ useKeys }: { useKeys: () => void }) {
  useKeys();
  return null;
}

/** The sheet, over a table whose keys these are. */
function openSettings(useKeys: () => void = noKeys) {
  const store = createStore();
  render(
    <Provider store={store}>
      <TableKeys useKeys={useKeys} />
      <SettingsDialog isOpen onOpenChange={() => undefined} />
    </Provider>,
  );
  return store;
}

const soundSwitch = () => screen.getByRole("switch", { name: "Sound" });
const volumeSlider = () =>
  screen.getByRole("slider", { name: "Effects volume" });

it("has the sound on at first", () => {
  openSettings();

  expect(soundSwitch().getAttribute("aria-checked")).toBe("true");
});

it("mutes by the switch", () => {
  const store = openSettings();

  fireEvent.click(soundSwitch());

  expect(store.get(isSoundMutedAtom)).toBe(true);
});

it("sets the volume by the slider", () => {
  const store = openSettings();

  fireEvent.change(volumeSlider(), { target: { value: "35" } });

  expect(store.get(effectsVolumeAtom)).toBe(35);
});

it("stays muted as the volume changes", () => {
  const store = openSettings();
  fireEvent.click(soundSwitch());

  fireEvent.change(volumeSlider(), { target: { value: "35" } });

  expect(store.get(isSoundMutedAtom)).toBe(true);
});

it.each([
  ["switch", soundSwitch],
  ["slider", volumeSlider],
])("mutes on Q with the focus on the %s", (_, control) => {
  const store = openSettings();

  fireEvent.keyDown(control(), { key: "q" });

  expect(store.get(isSoundMutedAtom)).toBe(true);
});

it.each([
  ["blackjack", () => useTableShortcuts(null)],
  ["roulette", useRouletteShortcuts],
])("mutes once on Q over %s's own keys", (_, useKeys) => {
  const store = openSettings(useKeys);

  fireEvent.keyDown(soundSwitch(), { key: "q" });

  expect(store.get(isSoundMutedAtom)).toBe(true);
});

it("turns the sound back on with a second Q", () => {
  const store = openSettings();
  fireEvent.keyDown(soundSwitch(), { key: "q" });

  fireEvent.keyDown(soundSwitch(), { key: "q" });

  expect(store.get(isSoundMutedAtom)).toBe(false);
});

it.each([
  { repeat: true },
  { ctrlKey: true },
  { altKey: true },
  { metaKey: true },
])("leaves the sound alone on Q with %o", (init) => {
  const store = openSettings();

  fireEvent.keyDown(soundSwitch(), { key: "q", ...init });

  expect(store.get(isSoundMutedAtom)).toBe(false);
});
