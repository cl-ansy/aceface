import { describe, expect, it } from "vitest";

import { CHIP_FACES, chipLabel } from "@/scene/blackjack/chipFace";
import { CHIP_DENOMINATIONS } from "@/scene/blackjack/chips";
import { BODY_TEXT_RATIO, contrastRatio } from "@/styles/contrast";

describe("CHIP_FACES", () => {
  it.each(CHIP_DENOMINATIONS)("gives the %s chip readable text", (chip) => {
    const { fill, text } = CHIP_FACES[chip];

    expect(contrastRatio(text, fill)).toBeGreaterThanOrEqual(BODY_TEXT_RATIO);
  });
});

describe("chipLabel", () => {
  it.each([
    [1000, "1K"],
    [5000, "5K"],
    [10_000, "10K"],
  ] as const)("labels %s as %s", (credits, label) => {
    expect(chipLabel(credits)).toBe(label);
  });

  it("labels a value under 1,000 in full", () => {
    expect(chipLabel(500)).toBe("500");
  });
});
