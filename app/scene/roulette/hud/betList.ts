import { atom } from "jotai";

import { spotCreditCents, SPOTS } from "@aceface/engine/roulette";
import type { Bets, Pocket, Spot } from "@aceface/engine/roulette";

import { payoutText, spotName } from "@/scene/roulette/hud/spotText";
import { roundOnFelt } from "@/scene/roulette/pieces/layoutChips";
import {
  displayedRouletteViewAtom,
  lastRoundSeatAtom,
  stakeCents,
} from "@/state/rouletteAtoms";
import { layoutBetsAtom } from "@/state/rouletteBets";

export type BetRow = {
  readonly spotId: string;
  readonly name: string;
  readonly payout: string;
  readonly cents: number;
  /** What it came to, or null until the ball lands. */
  readonly netCents: number | null;
};

export type BetList = {
  readonly rows: ReadonlyArray<BetRow>;
  readonly totalCents: number;
};

const NO_BETS: Bets = {};

/** A bare number would read as an amount beside the one that's down. */
function betName(spot: Spot): string {
  const name = spotName(spot);
  return spot.kind === "straight" ? `Number ${name}` : name;
}

function isWin({ netCents }: BetRow): boolean {
  return netCents !== null && netCents > 0;
}

/** Bets by amount, the largest first, after the winning ones once the ball has landed in `pocket`. */
export function betList(bets: Bets, pocket: Pocket | null): BetList {
  const rows = SPOTS.flatMap((spot): ReadonlyArray<BetRow> => {
    const cents = bets[spot.id] ?? 0;
    return cents === 0
      ? []
      : [
          {
            spotId: spot.id,
            name: betName(spot),
            payout: payoutText(spot),
            cents,
            netCents:
              pocket === null
                ? null
                : spotCreditCents(spot.id, cents, pocket) - cents,
          },
        ];
  });
  return {
    rows: rows.toSorted(
      (a, b) => Number(isWin(b)) - Number(isWin(a)) || b.cents - a.cents,
    ),
    totalCents: stakeCents(bets),
  };
}

/** Your bets on the layout, or how they came out from the landing until they're cleared or you make the next ones. */
export const betListAtom = atom((get): BetList => {
  const view = get(displayedRouletteViewAtom);
  const yourBets = get(layoutBetsAtom);
  const lastRound = view === null ? null : roundOnFelt(view, yourBets);
  if (lastRound === null) {
    return betList(yourBets, null);
  }
  const seat = get(lastRoundSeatAtom);
  const yours = lastRound.seats.find((each) => each.seat === seat);
  return betList(yours?.bets ?? NO_BETS, lastRound.pocket);
});
