import {
  CENTS_PER_CREDIT,
  SEAT_COUNT,
  tableRulesSchema,
} from "@aceface/engine/blackjack";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import type { ChipDenomination } from "@/lib/chips";
import { MAX_PURSE_CHIPS } from "@/scene/blackjack/pieces/purse";

/**
 * The most chips a stack draws, and what the meshes budget for one: the
 * fewest chips of any amount under 30,000 credits. A bigger amount draws
 * its largest chips up to this many, and the HUD carries the exact amount.
 */
export const MAX_CHIPS_PER_STACK = 20;
/**
 * The stacks a bet, a double or insurance stands in side by side. What
 * they can't draw of it goes into the rack as it's paid.
 */
export const WAGER_STACKS = 2;

const MAX_HANDS_PER_SEAT = Math.max(
  ...tableRulesSchema.shape.maxSplitHands.options.map((option) => option.value),
);
// Each hand has its bet, a double and a payout, and a seat has insurance,
// each wager in up to WAGER_STACKS. Twice that covers stacks still leaving
// while the next ones arrive.
const STACKS_PER_SEAT =
  2 * (MAX_HANDS_PER_SEAT * (2 * WAGER_STACKS + 1) + WAGER_STACKS);
// A purse changing holds its old chips and its new ones for a moment.
const PURSES_PER_SEAT = 2;
export const CHIP_CAPACITY =
  SEAT_COUNT *
  (STACKS_PER_SEAT * MAX_CHIPS_PER_STACK + PURSES_PER_SEAT * MAX_PURSE_CHIPS);

/**
 * The chips for an amount, bottom to top: its whole credits broken largest
 * first, the fewest chips that make it, up to `most`. A fraction of a
 * credit draws no chip.
 */
export function chipStack(
  amountCents: number,
  most = MAX_CHIPS_PER_STACK,
): ReadonlyArray<ChipDenomination> {
  let credits = Math.floor(amountCents / CENTS_PER_CREDIT);
  const stack: Array<ChipDenomination> = [];
  for (const denomination of CHIP_DENOMINATIONS) {
    while (credits >= denomination && stack.length < most) {
      stack.push(denomination);
      credits -= denomination;
    }
  }
  return stack;
}
