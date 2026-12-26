import type { RoundSummary, SeatNumber } from "@aceface/engine/roulette";

import { formatCredits } from "@/lib/currency";
import { pocketText } from "@/scene/roulette/pocketText";
import type { LandedEvent } from "@/scene/roulette/timeline/timeline";

function outcomeLine(netCents: number): string {
  if (netCents === 0) {
    return "You broke even.";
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
