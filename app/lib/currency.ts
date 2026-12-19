import { CENTS_PER_CREDIT } from "@game/blackjack/rules";

/** A placeholder until phase 10 names the currency. */
export const CURRENCY_NAME = "credits";

// en-US grouping, so the output doesn't depend on the browser's locale.
const creditsFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCredits(cents: number): string {
  return `${creditsFormat.format(cents / CENTS_PER_CREDIT)} ${CURRENCY_NAME}`;
}
