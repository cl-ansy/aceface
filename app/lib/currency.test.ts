import { describe, expect, it } from "vitest";

import { formatAmount, formatCredits } from "@/lib/currency";

describe("formatAmount", () => {
  it.each([
    [5000, "50"],
    [100_000, "1,000"],
    [0, "0"],
    [-1500, "-15"],
  ])("writes whole credits without decimals: %i cents as %s", (cents, text) => {
    expect(formatAmount(cents)).toBe(text);
  });

  it.each([
    [750, "7.50"],
    [100_005, "1,000.05"],
    [-250, "-2.50"],
  ])("writes cents with two decimals: %i cents as %s", (cents, text) => {
    expect(formatAmount(cents)).toBe(text);
  });
});

describe("formatCredits", () => {
  it("adds the currency's name", () => {
    expect(formatCredits(750)).toBe("7.50 credits");
  });
});
