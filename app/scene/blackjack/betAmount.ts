import { CENTS_PER_CREDIT } from "@game/blackjack/rules";
import type { TableRules } from "@game/blackjack/rules";

function wholeCredits(cents: number): number {
  return Math.floor(cents / CENTS_PER_CREDIT) * CENTS_PER_CREDIT;
}

/**
 * The bet the HUD sends: whole credits within the table's limits and the
 * balance. Under the minimum it stays at the minimum, which the reducer
 * refuses when the balance can't cover it.
 */
export function clampBetCents(
  requestedCents: number,
  rules: Pick<TableRules, "minBetCents" | "maxBetCents">,
  balanceCents: number,
): number {
  if (!Number.isFinite(requestedCents)) {
    return rules.minBetCents;
  }
  const ceiling = Math.min(rules.maxBetCents, wholeCredits(balanceCents));
  const amount = Math.min(wholeCredits(requestedCents), ceiling);
  return Math.max(amount, rules.minBetCents);
}

/** The amount after adding a chip of this many credits, stopping at the limit or the balance. */
export function addChip(
  amountCents: number,
  chipCredits: number,
  rules: Pick<TableRules, "minBetCents" | "maxBetCents">,
  balanceCents: number,
): number {
  return clampBetCents(
    amountCents + chipCredits * CENTS_PER_CREDIT,
    rules,
    balanceCents,
  );
}

/** The bet to send for this amount, or null when it's under the minimum or the balance is. */
export function betToPlace(
  amountCents: number,
  rules: Pick<TableRules, "minBetCents" | "maxBetCents">,
  balanceCents: number,
): number | null {
  if (amountCents < rules.minBetCents || balanceCents < rules.minBetCents) {
    return null;
  }
  return clampBetCents(amountCents, rules, balanceCents);
}

/** The amount after taking off a chip of this many credits: nothing once it drops under the minimum. */
export function removeChip(
  amountCents: number,
  chipCredits: number,
  rules: Pick<TableRules, "minBetCents" | "maxBetCents">,
  balanceCents: number,
): number {
  const next = amountCents - chipCredits * CENTS_PER_CREDIT;
  return next < rules.minBetCents
    ? 0
    : clampBetCents(next, rules, balanceCents);
}
