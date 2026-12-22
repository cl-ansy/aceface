import { createStore } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** The panel's state on a freshly loaded page, with the panel showing it. */
async function loadedPanel() {
  vi.resetModules();
  const { devPanelOpenAtom } = await import("@/dev/devPanelAtom");
  const store = createStore();
  store.sub(devPanelOpenAtom, () => {});
  return {
    isOpen: () => store.get(devPanelOpenAtom),
    open: () => store.set(devPanelOpenAtom, true),
  };
}

beforeEach(() => {
  const items = new Map<string, string>();
  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("starts closed in a new tab", async () => {
  const panel = await loadedPanel();

  expect(panel.isOpen()).toBe(false);
});

it("is still open after a reload", async () => {
  const panel = await loadedPanel();
  panel.open();

  const reloaded = await loadedPanel();

  expect(reloaded.isOpen()).toBe(true);
});
