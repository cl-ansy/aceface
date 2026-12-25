import { describe, expect, it } from "vitest";

import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";

import {
  chipStack,
  MAX_CHIPS_PER_STACK,
} from "@/scene/blackjack/pieces/chipStack";

describe("chipStack", () => {
  it("draws a 10,000 bet as one chip", () => {
    expect(chipStack(10_000 * CENTS_PER_CREDIT)).toEqual([10_000]);
  });

  it("breaks the credits largest first", () => {
    expect(chipStack(1250)).toEqual([10, 1, 1]);
  });

  it("draws no chip for a fraction of a credit", () => {
    expect(chipStack(150)).toEqual([1]);
  });

  it("draws every credit of an amount under 30,000 credits", () => {
    const stack = chipStack(2_999_900);

    expect(stack.reduce((sum, chip) => sum + chip, 0)).toBe(29_999);
  });

  it(`draws no more than ${MAX_CHIPS_PER_STACK} chips of a bigger amount`, () => {
    const stack = chipStack(4_000_000_000);

    expect(stack).toHaveLength(MAX_CHIPS_PER_STACK);
  });
});
