import { createStore } from "jotai";
import { describe, expect, it } from "vitest";

import { FLOOR_COLOR } from "@/scene/common/meshes/Floor";
import globalsCss from "@/styles/globals.css?raw";
import {
  contrastRatio,
  CONTRAST_PAIRS,
  NON_TEXT_RATIO,
} from "@/styles/contrast";
import { bindTheme, DEFAULT_THEME, THEMES, themeAtom } from "@/styles/theme";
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

it.each(["logo", "logo-gold"])("draws %s clear of the room", (name) => {
  const color = new RegExp(`--color-${name}: (#[0-9a-f]{6});`)
    .exec(globalsCss)
    ?.at(1);

  expect(contrastRatio(color ?? "", FLOOR_COLOR)).toBeGreaterThanOrEqual(
    NON_TEXT_RATIO,
  );
});

describe("bindTheme", () => {
  it("starts the element on the default theme", () => {
    const element = { dataset: {} };

    bindTheme(createStore(), element);

    expect(element.dataset).toEqual({ theme: DEFAULT_THEME });
  });

  it("follows the theme when it changes", () => {
    const store = createStore();
    const element = { dataset: {} };
    bindTheme(store, element);

    store.set(themeAtom, "game-night");

    expect(element.dataset).toEqual({ theme: "game-night" });
  });

  it("stops following once unbound", () => {
    const store = createStore();
    const element = { dataset: {} };
    const unbind = bindTheme(store, element);

    unbind();
    store.set(themeAtom, "game-night");

    expect(element.dataset).toEqual({ theme: DEFAULT_THEME });
  });
});
