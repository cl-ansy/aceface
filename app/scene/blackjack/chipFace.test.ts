import { describe, expect, it } from "vitest";

import {
  CHIP_FACES,
  chipButtonName,
  chipLabel,
} from "@/scene/blackjack/chipFace";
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

describe("chipButtonName", () => {
  it("names the chip by its label", () => {
    expect(chipButtonName(1000, 0)).toBe("Add 1K");
  });

  it("says how many of the chip are in the bet", () => {
    expect(chipButtonName(1000, 2)).toBe("Add 1K, 2 in the bet");
  });
});
