import { atom } from "jotai";
import type { Store } from "jotai";

export const THEMES = ["game-night", "soft-brutal"] as const;
export type Theme = (typeof THEMES)[number];

/** The theme the app ships with. The dev panel and the style guide switch to the other one. */
export const DEFAULT_THEME: Theme = "soft-brutal";

export const themeAtom = atom<Theme>(DEFAULT_THEME);

export function isTheme(value: string | null): value is Theme {
  return THEMES.some((theme) => theme === value);
}

/** Keeps the element's `data-theme` on `themeAtom`. */
export function bindTheme(
  store: Store,
  element: { readonly dataset: Record<string, string | undefined> },
): () => void {
  const applyTheme = () => {
    element.dataset.theme = store.get(themeAtom);
  };
  applyTheme();
  return store.sub(themeAtom, applyTheme);
}
