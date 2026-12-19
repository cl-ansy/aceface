export const THEMES = ["game-night", "soft-brutal"] as const;
export type Theme = (typeof THEMES)[number];

/** The theme the app ships with. The other one shows only through THEME_PARAM in dev. */
export const DEFAULT_THEME: Theme = "soft-brutal";

/** `?theme=game-night` picks a theme in dev builds. */
export const THEME_PARAM = "theme";

export function isTheme(value: string | null): value is Theme {
  return THEMES.some((theme) => theme === value);
}

/** The theme for a page's query string: the named one in dev, the default otherwise. */
export function themeFor(search: string, isDev: boolean): Theme {
  const requested = new URLSearchParams(search).get(THEME_PARAM);
  return isDev && isTheme(requested) ? requested : DEFAULT_THEME;
}
