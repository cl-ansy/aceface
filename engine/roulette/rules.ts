import { z } from "zod";

import { BROKE_BELOW_CENTS } from "../markers.ts";

export const SEAT_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const SEAT_COUNT = SEAT_NUMBERS.length;
export const CENTS_PER_CREDIT = 100;
export const MISSED_WINDOWS_BEFORE_RELEASE = 3;
/** How long a table with players seated waits for a first bet before it releases them all. */
export const IDLE_TABLE_MS = 600_000;
/** How long the ball has to land on screen. A window opened before then counts from there. */
export const SPIN_MS = 10_000;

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

// A plain object, not a .refine: .partial() throws on an object with
// refinements, and the scenario schema needs .partial().
export const tableRulesSchema = z
  .object({
    /** For each spot, as the maximum is. */
    minBetCents: betLimitCents,
    maxBetCents: betLimitCents.nullable(),
    bettingWindowMs: z.number().int().min(5000).max(60_000),
  })
  .strict();

export type TableRules = Readonly<z.infer<typeof tableRulesSchema>>;

export const DEFAULT_TABLE_RULES: TableRules = {
  minBetCents: BROKE_BELOW_CENTS,
  maxBetCents: null,
  bettingWindowMs: 30_000,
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
