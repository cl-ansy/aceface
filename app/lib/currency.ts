import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";

/** A placeholder until phase 10 names the currency. */
export const CURRENCY_NAME = "credits";

// en-US grouping, so the output doesn't depend on the browser's locale.
const wholeFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});
const fractionFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "50" for whole credits, "7.50" when there are cents. */
export function formatAmount(cents: number): string {
  const format = cents % CENTS_PER_CREDIT === 0 ? wholeFormat : fractionFormat;
  return format.format(cents / CENTS_PER_CREDIT);
}

/** The amount with a plus when it's a gain: "+50", "-7.50" or "0". */
export function formatNet(cents: number): string {
  return cents > 0 ? `+${formatAmount(cents)}` : formatAmount(cents);
}

/** The amount with the currency's name, where a bare number wouldn't say what it counts. */
export function formatCredits(cents: number): string {
  return `${formatAmount(cents)} ${CURRENCY_NAME}`;
}
