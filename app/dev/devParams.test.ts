import { describe, expect, it } from "vitest";

import {
  DEV_ROUTES,
  DEV_TOGGLES,
  forBuild,
  isRouteActive,
  isToggleOn,
  routeSearch,
  toggleSearch,
} from "@/dev/devParams";
import type { DevRoute, DevToggle } from "@/dev/devParams";

function route(label: string): DevRoute {
  const found = DEV_ROUTES.find((candidate) => candidate.label === label);
  if (found === undefined) {
    throw new Error(`No dev route ${label}`);
  }
  return found;
}

function toggle(label: string): DevToggle {
  const found = DEV_TOGGLES.find((candidate) => candidate.label === label);
  if (found === undefined) {
    throw new Error(`No dev toggle ${label}`);
  }
  return found;
}

describe("routeSearch", () => {
  it("adds the route's param as a bare flag", () => {
    expect(routeSearch("", route("Replay"))).toBe("?replay");
  });

  it("replaces the route that was open", () => {
    expect(routeSearch("?replay", route("Style guide"))).toBe("?styleguide");
  });

  it("keeps the toggles that are on", () => {
    expect(routeSearch("?stats&theme=game-night", route("Replay"))).toBe(
      "?stats&theme=game-night&replay",
    );
  });

  it("clears every route for the plain table", () => {
    expect(routeSearch("?replay&stats", route("Table"))).toBe("?stats");
  });
});

describe("isRouteActive", () => {
  it("marks the table active when no route is open", () => {
    expect(isRouteActive("?stats", route("Table"))).toBe(true);
  });

  it("marks the table inactive while a route is open", () => {
    expect(isRouteActive("?replay", route("Table"))).toBe(false);
  });

  it("marks the open route active", () => {
    expect(isRouteActive("?styleguide", route("Style guide"))).toBe(true);
  });
});

describe("toggleSearch", () => {
  it("switches a flag on as a bare param", () => {
    expect(toggleSearch("?replay", toggle("Stats"), true)).toBe(
      "?replay&stats",
    );
  });

  it("switches a flag off without touching the route", () => {
    expect(toggleSearch("?replay&stats", toggle("Stats"), false)).toBe(
      "?replay",
    );
  });

  it("sets a valued toggle to its value", () => {
    expect(toggleSearch("", toggle("Game night theme"), true)).toBe(
      "?theme=game-night",
    );
  });

  it("leaves an empty query string when the last param goes", () => {
    expect(toggleSearch("?stats", toggle("Stats"), false)).toBe("");
  });
});

describe("isToggleOn", () => {
  it("reads a bare flag as on", () => {
    expect(isToggleOn("?stats", toggle("Stats"))).toBe(true);
  });

  it("reads a valued toggle as off when the param holds another value", () => {
    expect(isToggleOn("?theme=soft-brutal", toggle("Game night theme"))).toBe(
      false,
    );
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

  it("keeps the toggles that work in a production build", () => {
    expect(forBuild(DEV_TOGGLES, false).map(({ label }) => label)).toEqual([
      "Stats",
      "Old table",
    ]);
  });
});
