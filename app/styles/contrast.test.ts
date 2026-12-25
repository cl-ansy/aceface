import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/styles/contrast";

describe("contrastRatio", () => {
  it("gives 21 for black on white", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21);
  });

  it("gives 1 for a color on itself", () => {
    expect(contrastRatio("#7fd6c2", "#7fd6c2")).toBe(1);
  });

  it("gives the same ratio whichever color is on top", () => {
    expect(contrastRatio("#1f2330", "#eef0f6")).toBe(
      contrastRatio("#eef0f6", "#1f2330"),
    );
  });

  // The build's CSS minifier shortens what it can.
  it("reads a short hex as its long form", () => {
    expect(contrastRatio("#18f", "#111")).toBe(
      contrastRatio("#1188ff", "#111111"),
    );
  });

  it.each(["", "#ffff", "#ggg", "rgb(255 255 255)"])(
    "refuses %j, which isn't a three- or six-digit hex",
    (color) => {
      expect(() => contrastRatio(color, "#000000")).toThrow(/hex color/);
    },
  );
});
