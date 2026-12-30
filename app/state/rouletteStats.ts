import { atom } from "jotai";

import type { RoundSummary, SeatNumber } from "@aceface/engine/roulette";

import { stakeCents } from "@/state/rouletteAtoms";

/** What the spins you had a bet in came to. */
export type RouletteStats = {
  readonly spins: number;
  readonly wageredCents: number;
  readonly netCents: number;
  /** The best spin's net, 0 until one wins. */
  readonly biggestWinCents: number;
};

export const NO_ROULETTE_STATS: RouletteStats = {
  spins: 0,
  wageredCents: 0,
  netCents: 0,
  biggestWinCents: 0,
};

/** Your spins at this table since it was opened, as their balls land. */
export const rouletteStatsAtom = atom<RouletteStats>(NO_ROULETTE_STATS);

/** Adds a spin to the stats of the player at `seat`. One they had no bet in adds nothing. */
export function addSpin(
  stats: RouletteStats,
  summary: RoundSummary,
  seat: SeatNumber | null,
): RouletteStats {
  const yours = summary.seats.find((each) => each.seat === seat);
  if (yours === undefined) {
    return stats;
  }
  return {
    spins: stats.spins + 1,
    wageredCents: stats.wageredCents + stakeCents(yours.bets),
    netCents: stats.netCents + yours.netCents,
    biggestWinCents: Math.max(stats.biggestWinCents, yours.netCents),
  };
}
