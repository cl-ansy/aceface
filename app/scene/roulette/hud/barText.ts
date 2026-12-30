import type { Bets, Spot } from "@aceface/engine/roulette";

import { formatAmount, formatNet } from "@/lib/currency";
import { rejectionText } from "@/scene/common/hud/rejectionText";
import { payoutText } from "@/scene/roulette/hud/spotText";
import { pocketText } from "@/scene/roulette/pocketText";
import { stakeCents } from "@/state/rouletteAtoms";
import type { LastSpin } from "@/state/rouletteAtoms";
import type { PlacementRefusal } from "@/state/rouletteBets";
import type { Rejection } from "@/state/sending";

const LATE_TEXT = "Too late for your last chips";

export type BarText = {
  /** Null when there's nothing to say. */
  readonly title: string | null;
  /** What the last spin came to for you, or null when there's nothing to say. */
  readonly netCents: number | null;
  /** Whether the title is why your chip can't go where you're aiming. */
  readonly isRefusal: boolean;
  /** Whether the title is how your bets stand: what you have down in all, or that others are still betting. */
  readonly isAboutBets: boolean;
};

export type BarState = {
  readonly areBetsLocked: boolean;
  /** Whether the camera is on the wheel, as it is for a moment after a ball lands. */
  readonly isWatchingWheel: boolean;
  /** What the bar says in place of your bets, or null. */
  readonly notice: string | null;
  /** Whether you're in a seat with chips to bet. */
  readonly canBet: boolean;
  readonly aimedSpot: Spot | null;
  readonly aimRefusal: PlacementRefusal | null;
  /** Your chips as they stand on the felt. */
  readonly bets: Bets;
  readonly isReady: boolean;
  readonly lastSpin: LastSpin | null;
};

/** What a spin came to for you. A bare 0 after the number would read as part of it. */
export function netText(netCents: number): string {
  return netCents === 0 ? "Net 0" : formatNet(netCents);
}

/** Why the table didn't take your chips, or null. It goes before everything else the bar says. */
export function problemText(
  rejection: Rejection | null,
  areChipsLate: boolean,
): string | null {
  if (rejection !== null) {
    return rejectionText(rejection);
  }
  return areChipsLate ? LATE_TEXT : null;
}

function said(title: string | null, netCents: number | null = null): BarText {
  return { title, netCents, isRefusal: false, isAboutBets: false };
}

function aimText(spot: Spot, bets: Bets): string {
  const downCents = bets[spot.id] ?? 0;
  const payout = payoutText(spot);
  return downCents === 0
    ? `Pays ${payout}`
    : `${formatAmount(downCents)} pays ${payout}`;
}

/** What the table is waiting for, what the spot you're aiming at pays, or how the last spin ended. */
export function barText({
  areBetsLocked,
  isWatchingWheel,
  notice,
  canBet,
  aimedSpot,
  aimRefusal,
  bets,
  isReady,
  lastSpin,
}: BarState): BarText {
  if (areBetsLocked) {
    return said("No more bets");
  }
  const result =
    lastSpin === null
      ? null
      : said(pocketText(lastSpin.pocket), lastSpin.netCents);
  // A spot can still be aimed at from before the spin.
  if (result !== null && isWatchingWheel) {
    return result;
  }
  if (notice !== null || !canBet) {
    return said(notice);
  }
  if (aimedSpot !== null) {
    return aimRefusal === null
      ? said(aimText(aimedSpot, bets))
      : {
          title: rejectionText({ reason: aimRefusal, sent: null }),
          netCents: null,
          isRefusal: true,
          isAboutBets: false,
        };
  }
  const downCents = stakeCents(bets);
  const isAboutBets = downCents > 0;
  if (isReady) {
    return { ...said("Others betting"), isAboutBets };
  }
  if (isAboutBets) {
    return { ...said(`Your bet ${formatAmount(downCents)}`), isAboutBets };
  }
  return result ?? said("Bet on the layout");
}
