import { describe, expect, it } from "vitest";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import { CHIP_COLORS, chipButtonName } from "@/scene/blackjack/bar/chipFace";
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

describe("chipButtonName", () => {
  it("names the chip by its label", () => {
    expect(chipButtonName(1000, 0)).toBe("Add 1K");
  });

  it("says how many of the chip are in the bet", () => {
    expect(chipButtonName(1000, 2)).toBe("Add 1K, 2 in the bet");
  });
});
