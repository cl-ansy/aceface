import { z } from "zod";

import { BROKE_BELOW_CENTS } from "../markers.ts";

export const SEAT_NUMBERS = [1, 2, 3, 4, 5, 6, 7] as const;
export const SEAT_COUNT = SEAT_NUMBERS.length;
export const CENTS_PER_CREDIT = 100;
export const BLACKJACK_PAYOUT = 1.5;
export const INSURANCE_PAYOUT = 2;
export const INSURANCE_SHARE_OF_BET = 0.5;
export const SURRENDER_LOSS_SHARE = 0.5;
export const MISSED_WINDOWS_BEFORE_RELEASE = 3;
/** How long a table with players seated waits for a first bet before it releases them all. */
export const IDLE_TABLE_MS = 600_000;

export type SeatNumber = (typeof SEAT_NUMBERS)[number];

export function isSeatNumber(value: number): value is SeatNumber {
  return Number.isInteger(value) && value >= 1 && value <= SEAT_COUNT;
}

const MIN_BET_LIMIT_CENTS = 100;
const MAX_BET_LIMIT_CENTS = 1_000_000;

const betLimitCents = z
  .number()
  .int()
  .min(MIN_BET_LIMIT_CENTS)
  .max(MAX_BET_LIMIT_CENTS)
  .multipleOf(CENTS_PER_CREDIT);

const windowMs = (min: number, max: number) =>
  z.number().int().min(min).max(max);

// A plain object, not a .refine: .partial() throws on an object with
// refinements, and the scenario schema needs .partial().
export const tableRulesSchema = z
  .object({
    deckCount: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(4),
      z.literal(6),
      z.literal(8),
    ]),
    penetration: z.number().min(0.5).max(0.75),
    dealerHitsSoft17: z.boolean(),
    doubleOn: z.enum(["anyTwo", "nineToEleven", "tenToEleven"]),
    doubleAfterSplit: z.boolean(),
    maxSplitHands: z.union([z.literal(2), z.literal(3)]),
    resplitAces: z.boolean(),
    hitSplitAces: z.boolean(),
    surrender: z.enum(["none", "late"]),
    minBetCents: betLimitCents,
    maxBetCents: betLimitCents.nullable(),
    bettingWindowMs: windowMs(5000, 60_000),
    insuranceWindowMs: windowMs(5000, 30_000),
    turnTimeoutMs: windowMs(10_000, 60_000),
  })
  .strict();

export type TableRules = Readonly<z.infer<typeof tableRulesSchema>>;

export const MAX_DECK_COUNT = Math.max(
  ...tableRulesSchema.shape.deckCount.options.map((option) => option.value),
);

export const DEFAULT_TABLE_RULES: TableRules = {
  deckCount: 6,
  penetration: 0.75,
  dealerHitsSoft17: false,
  doubleOn: "anyTwo",
  doubleAfterSplit: true,
  maxSplitHands: 3,
  resplitAces: false,
  hitSplitAces: false,
  surrender: "late",
  minBetCents: BROKE_BELOW_CENTS,
  maxBetCents: null,
  bettingWindowMs: 20_000,
  insuranceWindowMs: 15_000,
  turnTimeoutMs: 25_000,
};

export function createTableRules(
  overrides: Partial<TableRules> = {},
): TableRules {
  const rules = tableRulesSchema.parse({
    ...DEFAULT_TABLE_RULES,
    ...overrides,
  });
  if (rules.maxBetCents !== null && rules.minBetCents > rules.maxBetCents) {
    throw new Error(
      `minBetCents ${rules.minBetCents} is over maxBetCents ${rules.maxBetCents}`,
    );
  }
  return rules;
}
