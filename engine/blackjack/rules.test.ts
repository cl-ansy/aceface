import { describe, expect, it } from "vitest";

import { createTableRules, IDLE_TABLE_MS, MAX_DECK_COUNT } from "./rules.ts";
import type { TableRules } from "./rules.ts";

type Override = { readonly [Rule in keyof TableRules]?: number };

const VALID_EDGES: ReadonlyArray<Override> = [
  { deckCount: 1 },
  { deckCount: 8 },
  { penetration: 0.5 },
  { penetration: 0.75 },
  { maxSplitHands: 2 },
  { maxSplitHands: 3 },
  { minBetCents: 100 },
  { minBetCents: 1_000_000 },
  { minBetCents: 1_000_000, maxBetCents: 1_000_000 },
  { maxBetCents: 100 },
  { maxBetCents: 1_000_000 },
  { bettingWindowMs: 5000 },
  { bettingWindowMs: 60_000 },
  { insuranceWindowMs: 5000 },
  { insuranceWindowMs: 30_000 },
  { turnTimeoutMs: 10_000 },
  { turnTimeoutMs: 60_000 },
];

const PAST_EDGES: ReadonlyArray<Override> = [
  { deckCount: 0 },
  { deckCount: 3 },
  { deckCount: 9 },
  { penetration: 0.49 },
  { penetration: 0.76 },
  { maxSplitHands: 1 },
  { maxSplitHands: 4 },
  { minBetCents: 0 },
  { minBetCents: 1_000_100 },
  { maxBetCents: 1_000_100 },
  { bettingWindowMs: 4999 },
  { bettingWindowMs: 60_001 },
  { insuranceWindowMs: 4999 },
  { insuranceWindowMs: 30_001 },
  { turnTimeoutMs: 9999 },
  { turnTimeoutMs: 60_001 },
];

// Widened to object so out-of-range and unknown rules get past the type.
const createFrom = (override: object) => createTableRules(override);

describe("createTableRules", () => {
  it("returns the defaults with no overrides", () => {
    expect(createTableRules()).toEqual({
      deckCount: 6,
      penetration: 0.75,
      dealerHitsSoft17: false,
      doubleOn: "anyTwo",
      doubleAfterSplit: true,
      maxSplitHands: 3,
      resplitAces: false,
      hitSplitAces: false,
      surrender: "late",
      minBetCents: 100,
      maxBetCents: null,
      bettingWindowMs: 20_000,
      insuranceWindowMs: 15_000,
      turnTimeoutMs: 25_000,
    });
  });

  it.each(VALID_EDGES)("accepts %j", (override) => {
    expect(createFrom(override)).toMatchObject(override);
  });

  it.each(PAST_EDGES)("refuses %j", (override) => {
    expect(() => createFrom(override)).toThrow();
  });

  it("refuses a minimum over the maximum", () => {
    expect(() =>
      createTableRules({ minBetCents: 1000, maxBetCents: 500 }),
    ).toThrow("minBetCents 1000 is over maxBetCents 500");
  });

  it("accepts no maximum", () => {
    expect(createTableRules({ maxBetCents: null }).maxBetCents).toBeNull();
  });

  it("refuses a bet limit that isn't whole credits", () => {
    expect(() => createTableRules({ minBetCents: 150 })).toThrow();
  });

  it("refuses an unknown rule", () => {
    expect(() => createFrom({ cutCardAt: 10 })).toThrow();
  });
});

describe("IDLE_TABLE_MS", () => {
  it("is 10 minutes", () => {
    expect(IDLE_TABLE_MS).toBe(600_000);
  });
});

describe("MAX_DECK_COUNT", () => {
  it("is the largest deck count the rules accept", () => {
    expect(MAX_DECK_COUNT).toBe(8);
  });
});
