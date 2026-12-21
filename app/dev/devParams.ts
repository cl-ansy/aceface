export const REPLAY_PARAM = "replay";
export const STYLE_GUIDE_PARAM = "styleguide";

/** A dev page: the table with one of these params, or none for the plain table. */
export type DevRoute = {
  readonly label: string;
  readonly param: string | null;
  /** Whether it works only in dev builds, which alone carry the dev pages. */
  readonly devOnly: boolean;
};

export const DEV_ROUTES: ReadonlyArray<DevRoute> = [
  { label: "Table", param: null, devOnly: false },
  { label: "Replay", param: REPLAY_PARAM, devOnly: true },
  { label: "Style guide", param: STYLE_GUIDE_PARAM, devOnly: true },
];

/** The routes that work in this build. */
export function forBuild(
  routes: ReadonlyArray<DevRoute>,
  isDev: boolean,
): ReadonlyArray<DevRoute> {
  return routes.filter(({ devOnly }) => isDev || !devOnly);
}

function hasParam(search: string, param: string): boolean {
  return new URLSearchParams(search).has(param);
}

/** The query string for a route, its param as a bare flag. */
export function routeSearch(route: DevRoute): string {
  return route.param === null ? "" : `?${route.param}`;
}

export function isRouteActive(search: string, route: DevRoute): boolean {
  return route.param === null
    ? DEV_ROUTES.every(
        ({ param }) => param === null || !hasParam(search, param),
      )
    : hasParam(search, route.param);
}
