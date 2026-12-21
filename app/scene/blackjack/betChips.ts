import { CENTS_PER_CREDIT } from "@game/blackjack/rules";
import type { TableRules } from "@game/blackjack/rules";

import type { ChipDenomination } from "@/scene/blackjack/chips";

/** The chips in the bet you're building, in the order you added them. */
export type BetChips = ReadonlyArray<ChipDenomination>;

type Limits = Pick<TableRules, "minBetCents" | "maxBetCents">;

/** The most you can bet: your balance in whole credits, or the table's maximum if it has one and it's lower. */
export function ceilingCents(rules: Limits, balanceCents: number): number {
  const wholeBalance =
    Math.floor(balanceCents / CENTS_PER_CREDIT) * CENTS_PER_CREDIT;
  return rules.maxBetCents === null
    ? wholeBalance
    : Math.min(rules.maxBetCents, wholeBalance);
}

export function chipsCents(chips: BetChips): number {
  return chips.reduce((sum, credits) => sum + credits * CENTS_PER_CREDIT, 0);
}

export function chipCount(chips: BetChips, credits: ChipDenomination): number {
  return chips.filter((chip) => chip === credits).length;
}

/** Whether another chip of this value fits under your balance and any table maximum. */
export function canAddChip(
  chips: BetChips,
  credits: ChipDenomination,
  rules: Limits,
  balanceCents: number,
): boolean {
  return (
    chipsCents(chips) + credits * CENTS_PER_CREDIT <=
    ceilingCents(rules, balanceCents)
  );
}

/** The chips without the last one of this value you added. */
export function withoutChip(
  chips: BetChips,
  credits: ChipDenomination,
): BetChips {
  const index = chips.lastIndexOf(credits);
  return index === -1 ? chips : chips.toSpliced(index, 1);
}

/**
 * The chips, taking off the latest until they fit your balance, for a bet
 * carried over from a round that left you with less.
 */
export function fitChips(
  chips: BetChips,
  rules: Limits,
  balanceCents: number,
): BetChips {
  const ceiling = ceilingCents(rules, balanceCents);
  let fitted = chips;
  while (chipsCents(fitted) > ceiling) {
    fitted = fitted.slice(0, -1);
  }
  return fitted;
}

/**
 * The chips to hold on to: fitted to your balance while you can place a
 * bet with them, so a chip you saw taken off never comes back once the
 * balance recovers. Whole otherwise, since a round's stake is off the
 * balance, as is a bet still landing.
 */
export function keptChips(
  chips: BetChips,
  rules: Limits,
  balanceCents: number,
  placingBet: boolean,
  canBet: boolean,
): BetChips {
  return placingBet && canBet ? fitChips(chips, rules, balanceCents) : chips;
}

/**
 * The chips after `steps` of one value: added while each fits, or taken off
 * when `steps` is negative, starting from the chips fitted to your balance.
 */
export function stepChips(
  chips: BetChips,
  credits: ChipDenomination,
  steps: number,
  rules: Limits,
  balanceCents: number,
): BetChips {
  let next = fitChips(chips, rules, balanceCents);
  for (let step = 0; step < Math.abs(steps); step++) {
    if (steps < 0) {
      next = withoutChip(next, credits);
    } else if (canAddChip(next, credits, rules, balanceCents)) {
      next = [...next, credits];
    }
  }
  return next;
}

/** The bet to send for these chips, or null while they're under the minimum or over what you can bet. */
export function betToPlace(
  chips: BetChips,
  rules: Limits,
  balanceCents: number,
): number | null {
  const amount = chipsCents(chips);
  return amount < rules.minBetCents ||
    amount > ceilingCents(rules, balanceCents)
    ? null
    : amount;
}
