import { describe, expect, it } from "vitest";

import globalsCss from "@/styles/globals.css?raw";
import { contrastRatio, CONTRAST_PAIRS } from "@/styles/contrast";
import { DEFAULT_THEME, THEMES, themeFor } from "@/styles/theme";
import type { Theme } from "@/styles/theme";

const VARIABLE = /--theme-([\w-]+):\s*([^;]+);/g;

function themeVariables(theme: Theme): ReadonlyMap<string, string> {
  const block = new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`)
    .exec(globalsCss)
    ?.at(1);
  if (block === undefined) {
    throw new Error(`No [data-theme="${theme}"] block in globals.css`);
  }
  return new Map(
    [...block.matchAll(VARIABLE)].map(([, name, value]) => [
      name ?? "",
      (value ?? "").trim(),
    ]),
  );
}

function variable(
  variables: ReadonlyMap<string, string>,
  name: string,
): string {
  const value = variables.get(name);
  if (value === undefined) {
    throw new Error(`No --theme-${name}`);
  }
  return value;
}

describe.each(THEMES)("the %s theme", (theme) => {
  const variables = themeVariables(theme);

  it.each(CONTRAST_PAIRS)(
    "draws $foreground on $background at $minimum:1 or more",
    ({ foreground, background, minimum }) => {
      const ratio = contrastRatio(
        variable(variables, foreground),
        variable(variables, background),
      );

      expect(ratio).toBeGreaterThanOrEqual(minimum);
    },
  );

  it("sets the same variables as the default theme", () => {
    const defaults = themeVariables(DEFAULT_THEME);

    expect([...variables.keys()].toSorted()).toEqual(
      [...defaults.keys()].toSorted(),
    );
  });
});

describe("themeFor", () => {
  it("picks the named theme in dev", () => {
    expect(themeFor("?theme=soft-brutal", true)).toBe("soft-brutal");
  });

  it("ignores the named theme outside dev", () => {
    expect(themeFor("?theme=soft-brutal", false)).toBe(DEFAULT_THEME);
  });

  it("falls back to the default for an unknown theme", () => {
    expect(themeFor("?theme=neon", true)).toBe(DEFAULT_THEME);
  });
});
