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
