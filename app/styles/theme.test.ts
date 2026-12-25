import { describe, expect, it } from "vitest";

import { FLOOR_COLOR, ROOM_COLOR } from "@/scene/common/meshes/Floor";
import {
  contrastRatio,
  CONTRAST_PAIRS,
  NON_TEXT_RATIO,
} from "@/styles/contrast";
import globalsCss from "@/styles/globals.css?raw";
import designMd from "/DESIGN.md?raw";

const REM_PX = 16;
/** A name for the accent that the design format asks for, with no token of its own. */
const DESIGN_ONLY_COLOR = "primary";
const css = globalsCss.replaceAll(/\/\*.*?\*\//gs, "");

type TextSize = { readonly fontPx: number; readonly linePx: number };

function color(name: string): string {
  const value = new RegExp(`--color-${name}: (#[0-9a-f]{6});`).exec(css)?.at(1);
  if (value === undefined) {
    throw new Error(`No --color-${name}`);
  }
  return value;
}

it.each(CONTRAST_PAIRS)(
  "draws $foreground on $background at $minimum:1 or more",
  ({ foreground, background, minimum }) => {
    expect(
      contrastRatio(color(foreground), color(background)),
    ).toBeGreaterThanOrEqual(minimum);
  },
);

describe.each([
  { surface: "floor", background: FLOOR_COLOR },
  { surface: "room", background: ROOM_COLOR },
])("over the $surface", ({ background }) => {
  it.each(["text", "accent"])("draws the wordmark's %s clear of it", (name) => {
    expect(contrastRatio(color(name), background)).toBeGreaterThanOrEqual(
      NON_TEXT_RATIO,
    );
  });
});

/** What `pattern` captures, or an error, so a check never passes on nothing. */
function captured(
  pattern: RegExp,
  text: string,
  what: string,
): ReadonlyArray<string> {
  const match = pattern.exec(text);
  if (match === null) {
    throw new Error(`Can't read ${what}: ${text.slice(0, 80)}`);
  }
  return match.slice(1);
}

/** The indented lines under a key of DESIGN.md's front matter. */
function designSection(name: string): string {
  const [frontMatter = ""] = captured(
    /^---\n(.*?)\n---\n/s,
    designMd,
    "the front matter",
  );
  const [section = ""] = captured(
    new RegExp(`^${name}:\\n((?: .*(?:\\n|$))+)`, "m"),
    frontMatter,
    name,
  );
  return section.trimEnd();
}

/** The theme's declarations whose names start with `--${prefix}-`, without it. */
function themeTokens(prefix: string): ReadonlyMap<string, string> {
  const [before = "", theme = "", after = ""] = captured(
    /^(.*?)^@theme static \{\n(.*?)\n\}(.*)$/ms,
    css,
    "the theme",
  );
  const stray = new RegExp(`--${prefix}-[\\w*-]+\\s*:`).exec(before + after);
  if (stray !== null) {
    throw new Error(`Set outside the theme: ${stray[0]}`);
  }
  const lines = theme
    .split("\n")
    .filter((line) => line.trimStart().startsWith(`--${prefix}-`));
  if (lines.length === 0) {
    throw new Error(`No --${prefix}- in the theme`);
  }
  return new Map(
    lines.map((line) => {
      const [name = "", value = ""] = captured(
        new RegExp(`^ {2}--${prefix}-([\\w-]+): (.+);$`),
        line,
        "a token",
      );
      return [name, value];
    }),
  );
}

/** Hex as it's written, and the four numbers of a color with an alpha. */
function colorValue(value: string): string {
  return value.startsWith("#")
    ? value
    : captured(
        /^rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)[ ,/]+([\d.]+)\)$/,
        value,
        "a color",
      ).join(" ");
}

/** DESIGN.md's colors as written, references included. */
function writtenColors(): ReadonlyMap<string, string> {
  return new Map(
    designSection("colors")
      .split("\n")
      .map((line) => {
        const [name = "", value = ""] = captured(
          /^ {2}([\w-]+): "(.+)"$/,
          line,
          "a color",
        );
        return [name, value];
      }),
  );
}

function designColors(): Readonly<Record<string, string>> {
  const written = writtenColors();
  const tokens = [...written].filter(([name]) => name !== DESIGN_ONLY_COLOR);
  return Object.fromEntries(
    tokens.map(([name, value]) => {
      const reference = /^\{colors\.([\w-]+)\}$/.exec(value)?.[1];
      return [
        name,
        colorValue(
          reference === undefined ? value : (written.get(reference) ?? value),
        ),
      ];
    }),
  );
}

function themeColors(): Readonly<Record<string, string>> {
  return Object.fromEntries(
    [...themeTokens("color")].map(([name, value]) => [name, colorValue(value)]),
  );
}

function designSizes(): Readonly<Record<string, TextSize>> {
  return Object.fromEntries(
    designSection("typography")
      .split(/\n(?= {2}\S)/)
      .map((role) => {
        const [name = "", font, line] = captured(
          /^ {2}([\w-]+):\n.*^ {4}fontSize: ([\d.]+)px$.*^ {4}lineHeight: ([\d.]+)px$/ms,
          role,
          "a text size",
        );
        return [name, { fontPx: Number(font), linePx: Number(line) }];
      }),
  );
}

function themeSizes(): Readonly<Record<string, TextSize>> {
  const tokens = themeTokens("text");
  const names = [...tokens.keys()].filter((name) => !name.includes("--"));
  return Object.fromEntries(
    names.map((name) => {
      const [font] = captured(
        /^([\d.]+)rem$/,
        tokens.get(name) ?? "",
        `--text-${name}`,
      );
      const [line, unit] = captured(
        /^([\d.]+)(rem)?$/,
        tokens.get(`${name}--line-height`) ?? "",
        `--text-${name}--line-height`,
      );
      const fontPx = Number(font) * REM_PX;
      return [
        name,
        { fontPx, linePx: Number(line) * (unit === "rem" ? REM_PX : fontPx) },
      ];
    }),
  );
}

describe("DESIGN.md's front matter", () => {
  it("has the accent as its primary", () => {
    expect(writtenColors().get(DESIGN_ONLY_COLOR)).toBe("{colors.accent}");
  });

  it("has the theme's colors", () => {
    expect(designColors()).toEqual(themeColors());
  });

  it("has the theme's text sizes", () => {
    expect(designSizes()).toEqual(themeSizes());
  });
});
