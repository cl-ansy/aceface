import { describe, expect, it } from "vitest";

import { CHIP_FACES } from "@/scene/blackjack/chipFace";
import { CHIP_DENOMINATIONS } from "@/scene/blackjack/chips";
import { BODY_TEXT_RATIO, contrastRatio } from "@/styles/contrast";

describe("CHIP_FACES", () => {
  it.each(CHIP_DENOMINATIONS)("gives the %s chip readable text", (chip) => {
    const { fill, text } = CHIP_FACES[chip];

    expect(contrastRatio(text, fill)).toBeGreaterThanOrEqual(BODY_TEXT_RATIO);
  });
});
