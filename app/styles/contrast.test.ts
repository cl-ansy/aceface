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

  it("refuses a color that isn't six-digit hex", () => {
    expect(() => contrastRatio("#fff", "#000000")).toThrow(/six-digit hex/);
  });
});
