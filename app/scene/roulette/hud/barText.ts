import type { PublicView, SeatNumber } from "@aceface/engine/roulette";

import { formatAmount } from "@/lib/currency";
import { pocketText } from "@/scene/roulette/pocketText";
import { seatStakeCents } from "@/state/rouletteAtoms";

export type BarText = {
  readonly title: string;
  /** What the last spin came to for you, or null when there's nothing to say. */
  readonly netCents: number | null;
};

/** What the table is waiting for, or how the last spin ended, from the displayed view, which has no number before the ball lands. */
export function barText(view: PublicView, seat: SeatNumber | null): BarText {
  if (view.round !== null) {
    return { title: "No more bets", netCents: null };
  }
  const stake = seat === null ? 0 : seatStakeCents(view, seat);
  if (stake > 0) {
    return { title: `Your bet ${formatAmount(stake)} on red`, netCents: null };
  }
  if (view.lastRound === null) {
    return { title: "Place a bet", netCents: null };
  }
  const { pocket, seats } = view.lastRound;
  const yours = seats.find((each) => each.seat === seat);
  return { title: pocketText(pocket), netCents: yours?.netCents ?? null };
}
