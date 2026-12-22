import { describe, expect, it } from "vitest";

import { foilColour } from "@/scene/common/shaders/foil";

const PHASES = Array.from({ length: 100 }, (_, step) => step / 100);
// Green over red, in linear light. A card's red suits are under 0.1, and
// copper starts to read as red near 0.35.
const LEAST_GREEN = 0.45;

describe("foilColour", () => {
  it("never turns red, which would read as a diamond", () => {
    const greens = PHASES.map((phase) => {
      const [red, green] = foilColour(phase);
      return green / red;
    });

    expect(Math.min(...greens)).toBeGreaterThan(LEAST_GREEN);
  });

  it("stays warm, with less blue than green", () => {
    const blues = PHASES.map((phase) => {
      const [, green, blue] = foilColour(phase);
      return blue / green;
    });

    expect(Math.max(...blues)).toBeLessThan(1);
  });
});
