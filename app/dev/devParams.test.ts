import { describe, expect, it } from "vitest";

import {
  DEV_ROUTES,
  forBuild,
  isRouteActive,
  routeSearch,
} from "@/dev/devParams";
import type { DevRoute } from "@/dev/devParams";

function route(label: string): DevRoute {
  const found = DEV_ROUTES.find((candidate) => candidate.label === label);
  if (found === undefined) {
    throw new Error(`No dev route ${label}`);
  }
  return found;
}

describe("routeSearch", () => {
  it("gives the route's param as a bare flag", () => {
    expect(routeSearch(route("Replay"))).toBe("?replay");
  });

  it("gives an empty query string for the plain table", () => {
    expect(routeSearch(route("Table"))).toBe("");
  });
});

describe("isRouteActive", () => {
  it("marks the table active when no route is open", () => {
    expect(isRouteActive("", route("Table"))).toBe(true);
  });

  it("marks the table inactive while a route is open", () => {
    expect(isRouteActive("?replay", route("Table"))).toBe(false);
  });

  it("marks the open route active", () => {
    expect(isRouteActive("?styleguide", route("Style guide"))).toBe(true);
  });
});

describe("forBuild", () => {
  it("keeps every route in dev", () => {
    expect(forBuild(DEV_ROUTES, true)).toHaveLength(DEV_ROUTES.length);
  });

  it("drops the dev pages from a production build", () => {
    expect(forBuild(DEV_ROUTES, false).map(({ label }) => label)).toEqual([
      "Table",
    ]);
  });
});
