import { describe, expect, it } from "vitest";

import {
  betToPlace,
  canAddChip,
  chipCount,
  chipsCents,
  fitChips,
  keptChips,
  stepChips,
  withoutChip,
} from "@/scene/blackjack/betChips";

const LIMITS = { minBetCents: 500, maxBetCents: 50_000 };
const NO_MAXIMUM = { minBetCents: 500, maxBetCents: null };
const BALANCE_CENTS = 100_000;

describe("chipsCents", () => {
  it("adds up the chips in cents", () => {
    expect(chipsCents([25, 10, 10])).toBe(4500);
  });
});

describe("chipCount", () => {
  it("counts the chips of one value", () => {
    expect(chipCount([25, 10, 10], 10)).toBe(2);
  });
});

describe("canAddChip", () => {
  it("allows a chip that keeps the bet at the maximum", () => {
    expect(
      canAddChip(
        [50, 50, 50, 50, 50, 50, 50, 50, 50],
        50,
        LIMITS,
        BALANCE_CENTS,
      ),
    ).toBe(true);
  });

  it("refuses a chip that takes the bet over the maximum", () => {
    expect(
      canAddChip(
        [50, 50, 50, 50, 50, 50, 50, 50, 50, 25],
        50,
        LIMITS,
        BALANCE_CENTS,
      ),
    ).toBe(false);
  });

  it("allows a chip up to the balance at a table without a maximum", () => {
    const nineteenFifties = Array.from({ length: 19 }, (): 50 => 50);

    expect(canAddChip(nineteenFifties, 50, NO_MAXIMUM, BALANCE_CENTS)).toBe(
      true,
    );
  });

  it("refuses a chip that takes the bet over the balance", () => {
    expect(canAddChip([25], 10, LIMITS, 3000)).toBe(false);
  });

  it("counts only whole credits of the balance", () => {
    expect(canAddChip([25], 5, LIMITS, 2999)).toBe(false);
  });
});

describe("withoutChip", () => {
  it("takes off the last chip of that value", () => {
    expect(withoutChip([10, 25, 10, 5], 10)).toEqual([10, 25, 5]);
  });

  it("leaves the chips alone when none has that value", () => {
    const chips = [25, 5] as const;

    expect(withoutChip(chips, 10)).toBe(chips);
  });
});

describe("fitChips", () => {
  it("keeps chips that fit the balance", () => {
    expect(fitChips([25, 10], LIMITS, BALANCE_CENTS)).toEqual([25, 10]);
  });

  it("takes off the latest chips until the bet fits the balance", () => {
    expect(fitChips([25, 10, 10, 5], LIMITS, 4000)).toEqual([25, 10]);
  });
});

describe("keptChips", () => {
  it("keeps a chip trimmed while betting off once the balance recovers", () => {
    const kept = keptChips([500, 1000], NO_MAXIMUM, 80_000, true, true);

    expect(fitChips(kept, NO_MAXIMUM, 200_000)).toEqual([500]);
  });

  it("keeps the chips whole during a round", () => {
    expect(keptChips([500, 1000], NO_MAXIMUM, 80_000, false, true)).toEqual([
      500, 1000,
    ]);
  });

  it("keeps the chips whole while the bet they placed lands", () => {
    expect(keptChips([500, 100], NO_MAXIMUM, 2000, true, false)).toEqual([
      500, 100,
    ]);
  });
});

describe("betToPlace", () => {
  it("bets the chips' total", () => {
    expect(betToPlace([25, 10], LIMITS, BALANCE_CENTS)).toBe(3500);
  });

  it("refuses a bet under the minimum", () => {
    expect(betToPlace([1], LIMITS, BALANCE_CENTS)).toBeNull();
  });

  it("refuses a bet over the balance", () => {
    expect(betToPlace([25, 10], LIMITS, 3000)).toBeNull();
  });
});

describe("stepChips", () => {
  it("adds a chip for each step up", () => {
    expect(stepChips([25], 10, 3, LIMITS, BALANCE_CENTS)).toEqual([
      25, 10, 10, 10,
    ]);
  });

  it("takes off the latest of that value for each step down", () => {
    expect(stepChips([10, 25, 10, 10], 10, -2, LIMITS, BALANCE_CENTS)).toEqual([
      10, 25,
    ]);
  });

  it("stops adding at the balance", () => {
    expect(stepChips([25], 10, 3, LIMITS, 4500)).toEqual([25, 10, 10]);
  });

  it("stops taking off once none of that value is left", () => {
    expect(stepChips([25, 10], 10, -3, LIMITS, BALANCE_CENTS)).toEqual([25]);
  });

  it("fits the chips to the balance before stepping", () => {
    expect(stepChips([25, 10, 10], 5, 1, LIMITS, 4000)).toEqual([25, 10, 5]);
  });
});
