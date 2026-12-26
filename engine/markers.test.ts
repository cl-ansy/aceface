import { describe, expect, it } from "vitest";

import { DEFAULT_TABLE_RULES as BLACKJACK_RULES } from "./blackjack/rules.ts";
import { BROKE_BELOW_CENTS, isBroke } from "./markers.ts";
import { DEFAULT_TABLE_RULES as ROULETTE_RULES } from "./roulette/rules.ts";

const MIN_BET_CENTS = 500;
const rules = { minBetCents: MIN_BET_CENTS };

describe("isBroke", () => {
  it("is true a cent under the minimum bet", () => {
    expect(isBroke(MIN_BET_CENTS - 1, rules)).toBe(true);
  });

  it("is false at the minimum bet", () => {
    expect(isBroke(MIN_BET_CENTS, rules)).toBe(false);
  });
});

it.each([
  ["blackjack", BLACKJACK_RULES],
  ["roulette", ROULETTE_RULES],
])("a wallet is broke when it can't bet at %s", (_, { minBetCents }) => {
  expect(minBetCents).toBe(BROKE_BELOW_CENTS);
});
