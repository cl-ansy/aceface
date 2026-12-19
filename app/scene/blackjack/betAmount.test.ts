import { describe, expect, it } from "vitest";

import {
  addChip,
  betToPlace,
  clampBetCents,
  removeChip,
} from "@/scene/blackjack/betAmount";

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

describe("addChip", () => {
  it("adds the chip's credits", () => {
    expect(addChip(1000, 25, LIMITS, BALANCE_CENTS)).toBe(3500);
  });

  it("stops at the maximum bet", () => {
    expect(addChip(49_000, 50, LIMITS, BALANCE_CENTS)).toBe(50_000);
  });

  it("stops at the balance", () => {
    expect(addChip(10_000, 50, LIMITS, 12_000)).toBe(12_000);
  });

  it("sets an empty amount to the chip's credits", () => {
    expect(addChip(0, 50, LIMITS, BALANCE_CENTS)).toBe(5000);
  });

  it("starts from nothing at the minimum when the chip is under it", () => {
    expect(addChip(0, 1, LIMITS, BALANCE_CENTS)).toBe(500);
  });
});

describe("betToPlace", () => {
  it("places the amount when it's within the limits", () => {
    expect(betToPlace(2500, LIMITS, BALANCE_CENTS)).toBe(2500);
  });

  it("places nothing for a cleared amount", () => {
    expect(betToPlace(0, LIMITS, BALANCE_CENTS)).toBeNull();
  });

  it("places nothing when the balance is under the minimum", () => {
    expect(betToPlace(500, LIMITS, 400)).toBeNull();
  });

  it("lowers an amount the balance has fallen under to the balance", () => {
    expect(betToPlace(20_000, LIMITS, 12_000)).toBe(12_000);
  });
});

describe("removeChip", () => {
  it("takes the chip's credits off", () => {
    expect(removeChip(6000, 10, LIMITS, BALANCE_CENTS)).toBe(5000);
  });

  it("clears an amount the chip takes under the minimum", () => {
    expect(removeChip(800, 5, LIMITS, BALANCE_CENTS)).toBe(0);
  });

  it("leaves an empty amount empty", () => {
    expect(removeChip(0, 50, LIMITS, BALANCE_CENTS)).toBe(0);
  });
});
