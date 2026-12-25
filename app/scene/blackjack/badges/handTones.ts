import type { HandResult } from "@aceface/engine/blackjack";

import type { HandRow } from "@/scene/blackjack/badges/handRows";

export const RESULT_LABELS: Readonly<Record<HandResult, string>> = {
  blackjack: "Blackjack",
  win: "Win",
  push: "Push",
  lose: "Lose",
  bust: "Bust",
  surrender: "Surrendered",
  evenMoney: "Even money",
};

/** The results that leave the total out. */
export const WHOLE_RESULTS: ReadonlySet<HandResult> = new Set([
  "blackjack",
  "bust",
  "evenMoney",
]);

const LIVE = "border-accent bg-accent text-accent-text";
const WON = "bg-accent text-accent-text";
const LOST = "bg-loss text-loss-text";
const PLAIN = "bg-surface text-text";

const AMOUNT_TONES: Readonly<Record<HandResult, string>> = {
  blackjack: WON,
  win: WON,
  evenMoney: WON,
  push: PLAIN,
  lose: LOST,
  bust: LOST,
  surrender: LOST,
};

/** A hand badge's colors: brass while it's played or once it's yours and won, brick for a bust. */
export function badgeTone(
  { isActing, result }: HandRow,
  isYours: boolean,
): string {
  if (isActing) {
    return LIVE;
  }
  switch (result) {
    case "win":
    case "blackjack":
    case "evenMoney":
      return isYours ? LIVE : PLAIN;
    case "bust":
      return LOST;
    default:
      return PLAIN;
  }
}

/** An amount's colors: dark while the bet is out, then its result's. */
export function amountTone({ netCents, result }: HandRow): string {
  return netCents === null || result === null ? PLAIN : AMOUNT_TONES[result];
}
