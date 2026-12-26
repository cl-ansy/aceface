import { SPOTS } from "@aceface/engine/roulette";
import type { Bets, RoundSummary, SeatNumber } from "@aceface/engine/roulette";

import { formatAmount, formatCredits } from "@/lib/currency";
import { netText } from "@/scene/roulette/hud/barText";
import { spotName } from "@/scene/roulette/hud/spotText";
import { pocketText } from "@/scene/roulette/pocketText";
import type { LandedEvent } from "@/scene/roulette/timeline/timeline";

function outcomeLine(netCents: number): string {
  if (netCents === 0) {
    return `${netText(netCents)}.`;
  }
  return netCents > 0
    ? `You won ${formatCredits(netCents)}.`
    : `You lost ${formatCredits(-netCents)}.`;
}

/** The number, and what it did for the player at `seat` if they bet. */
export function spokenRound(
  { pocket, seats }: RoundSummary,
  seat: SeatNumber | null,
): string {
  const yours = seats.find((each) => each.seat === seat);
  const number = `${pocketText(pocket)}.`;
  return yours === undefined
    ? number
    : `${number} ${outcomeLine(yours.netCents)}`;
}

/** What you have down in all. */
export function spokenStake(bets: Bets): string {
  const cents = Object.values(bets).reduce((sum, each) => sum + each, 0);
  return cents === 0 ? "Nothing down." : `${formatAmount(cents)} down in all.`;
}

/** What's on a spot once a chip has gone there or come back. */
export function spokenChip(bets: Bets, spotId: string): string {
  const spot = SPOTS.find(({ id }) => id === spotId);
  const name = spot === undefined ? spotId : spotName(spot);
  const cents = bets[spotId] ?? 0;
  const amount = cents === 0 ? "Nothing" : formatAmount(cents);
  return `${amount} on ${name}. ${spokenStake(bets)}`;
}

/** What a screen reader says about the events that landed together, or null when no ball did. `seatAt` gives your seat as of an event. */
export function announcement(
  landed: ReadonlyArray<LandedEvent>,
  seatAt: (seq: number) => SeatNumber | null,
): string | null {
  const lines = landed.flatMap(({ event }) =>
    event.type === "roundEnded"
      ? [spokenRound(event.summary, seatAt(event.seq))]
      : [],
  );
  return lines.length === 0 ? null : lines.join(" ");
}
