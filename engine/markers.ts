/** What one marker lends. */
export const MARKER_CENTS = 100_000;

/** A wallet with less than this is broke, so no game's default minimum bet can be another amount. */
export const BROKE_BELOW_CENTS = 100;

/** Whether a balance is under the table's minimum bet, so it can't play. */
export function isBroke(
  balanceCents: number,
  { minBetCents }: { readonly minBetCents: number },
): boolean {
  return balanceCents < minBetCents;
}
