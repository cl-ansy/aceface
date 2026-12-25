import { describe, expect, it } from "vitest";

import { cn, SPACING_SIZES, TEXT_SIZES } from "@/lib/utils";
import globalsCss from "@/styles/globals.css?raw";

describe("cn", () => {
  it("knows every text size in globals.css", () => {
    const sizes = [...globalsCss.matchAll(/--text-((?:(?!--)[a-z-])+): /g)].map(
      ([, size]) => size,
    );

    expect(TEXT_SIZES).toEqual(sizes);
  });

  it("keeps a text size beside a text color", () => {
    expect(cn("text-action", "text-accent")).toBe("text-action text-accent");
  });

  it("lets a later text size win", () => {
    expect(cn("text-action", "text-side")).toBe("text-side");
  });

  it("knows every named spacing in globals.css", () => {
    const sizes = [...globalsCss.matchAll(/--spacing-([a-z-]+): /g)].map(
      ([, size]) => size,
    );

    expect(SPACING_SIZES).toEqual(sizes);
  });

  it("lets a later named spacing win", () => {
    expect(cn("min-w-0", "min-w-side-key-short")).toBe("min-w-side-key-short");
  });
});
