import { TABLE_PARAM } from "@/lib/table";
import { THEME_PARAM } from "@/styles/theme";

export const REPLAY_PARAM = "replay";
export const STYLE_GUIDE_PARAM = "styleguide";
export const STATS_PARAM = "stats";

/** A dev page: the table with one of these params, or none for the plain table. */
export type DevRoute = {
  readonly label: string;
  readonly param: string | null;
  /** Whether it works only in dev builds, which alone carry the dev pages and the theme switch. */
  readonly devOnly: boolean;
};

/** A flag that stays on across pages until it's switched off. */
export type DevToggle = {
  readonly label: string;
  readonly param: string;
  readonly value?: string;
  readonly devOnly: boolean;
};

export const DEV_ROUTES: ReadonlyArray<DevRoute> = [
  { label: "Table", param: null, devOnly: false },
  { label: "Replay", param: REPLAY_PARAM, devOnly: true },
  { label: "Style guide", param: STYLE_GUIDE_PARAM, devOnly: true },
];

export const DEV_TOGGLES: ReadonlyArray<DevToggle> = [
  { label: "Stats", param: STATS_PARAM, devOnly: false },
  { label: "Old table", param: TABLE_PARAM, value: "old", devOnly: false },
  {
    label: "Game night theme",
    param: THEME_PARAM,
    value: "game-night",
    devOnly: true,
  },
];

const ROUTE_PARAMS = DEV_ROUTES.flatMap(({ param }) =>
  param === null ? [] : [param],
);

// A flag with no value prints as `?stats`, not `?stats=`.
function format(params: URLSearchParams): string {
  const query = params.toString().replaceAll(/=(?=&|$)/g, "");
  return query === "" ? "" : `?${query}`;
}

/** The routes or toggles that work in this build. */
export function forBuild<T extends { readonly devOnly: boolean }>(
  entries: ReadonlyArray<T>,
  isDev: boolean,
): ReadonlyArray<T> {
  return entries.filter(({ devOnly }) => isDev || !devOnly);
}

export function hasParam(search: string, param: string): boolean {
  return new URLSearchParams(search).has(param);
}

/** The query string for a route, keeping every toggle that's on. */
export function routeSearch(search: string, route: DevRoute): string {
  const params = new URLSearchParams(search);
  for (const param of ROUTE_PARAMS) {
    params.delete(param);
  }
  if (route.param !== null) {
    params.set(route.param, "");
  }
  return format(params);
}

export function isRouteActive(search: string, route: DevRoute): boolean {
  return route.param === null
    ? ROUTE_PARAMS.every((param) => !hasParam(search, param))
    : hasParam(search, route.param);
}

export function isToggleOn(search: string, toggle: DevToggle): boolean {
  const value = new URLSearchParams(search).get(toggle.param);
  return toggle.value === undefined ? value !== null : value === toggle.value;
}

/** The query string with a toggle switched on or off, leaving the rest as it was. */
export function toggleSearch(
  search: string,
  toggle: DevToggle,
  on: boolean,
): string {
  const params = new URLSearchParams(search);
  if (on) {
    params.set(toggle.param, toggle.value ?? "");
  } else {
    params.delete(toggle.param);
  }
  return format(params);
}
