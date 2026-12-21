import type { HandResult } from "@aceface/engine/blackjack";

import type { HandRow } from "@/scene/blackjack/handRows";

const RESULT_TONES: Readonly<Record<HandResult, string>> = {
  blackjack: "bg-positive text-positive-text",
  win: "bg-positive text-positive-text",
  evenMoney: "bg-positive text-positive-text",
  push: "",
  lose: "bg-negative text-negative-text",
  bust: "bg-negative text-negative-text",
  surrender: "bg-negative text-negative-text",
};

const UNSETTLED_TAG = "bg-black/60 text-white";
const NEUTRAL_TAG = "bg-surface text-text";

/** A hand badge's colors: its result's, while the hand has one before it settles (a bust or a surrender). */
export function badgeTone(row: HandRow): string {
  const resultBeforeSettlement = row.netCents === null ? row.result : null;
  return resultBeforeSettlement === null
    ? ""
    : RESULT_TONES[resultBeforeSettlement];
}

/** An amount tag's colors: dark while the bet is out, then its result's, or neutral for a push. */
export function amountTagTone(row: HandRow): string {
  if (row.netCents === null || row.result === null) {
    return UNSETTLED_TAG;
  }
  return RESULT_TONES[row.result] || NEUTRAL_TAG;
}
