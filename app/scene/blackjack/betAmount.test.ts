import { describe, expect, it } from "vitest";

import { clampBetCents } from "@/scene/blackjack/betAmount";

const LIMITS = { minBetCents: 500, maxBetCents: 50_000 };
const BALANCE_CENTS = 100_000;

describe("clampBetCents", () => {
  it("raises an amount under the minimum to the minimum", () => {
    expect(clampBetCents(100, LIMITS, BALANCE_CENTS)).toBe(500);
  });

  it("lowers an amount over the maximum to the maximum", () => {
    expect(clampBetCents(90_000, LIMITS, BALANCE_CENTS)).toBe(50_000);
  });

  it("lowers an amount over the balance to the balance", () => {
    expect(clampBetCents(20_000, LIMITS, 12_000)).toBe(12_000);
  });

  it("drops part credits from the balance", () => {
    expect(clampBetCents(20_000, LIMITS, 12_050)).toBe(12_000);
  });

  it("drops part credits from the amount", () => {
    expect(clampBetCents(2550, LIMITS, BALANCE_CENTS)).toBe(2500);
  });

  it("stays at the minimum when the balance is under it", () => {
    expect(clampBetCents(1000, LIMITS, 200)).toBe(500);
  });

  it("falls back to the minimum for an amount that isn't a number", () => {
    expect(clampBetCents(Number.NaN, LIMITS, BALANCE_CENTS)).toBe(500);
  });
});
