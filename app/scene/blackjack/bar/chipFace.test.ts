import { describe, expect, it } from "vitest";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import {
  CHIP_COLORS,
  chipButtonName,
  chipLabel,
} from "@/scene/blackjack/bar/chipFace";
import globalsCss from "@/styles/globals.css?raw";

describe("CHIP_COLORS", () => {
  it.each(CHIP_DENOMINATIONS)(
    "has a color in globals.css for the %s chip",
    (chip) => {
      const name = /^var\((.*)\)$/.exec(CHIP_COLORS[chip])?.[1];

      expect(globalsCss).toContain(`${name}: #`);
    },
  );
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
