import type { RejectReason } from "./intents.ts";
import type { SeatNumber } from "./rules.ts";
import type { Phase, TableState } from "./state.ts";

/**
 * Every action on a round's hands or offers goes through this. A seat whose
 * player left mid-round can have a new player in it, who must not act for
 * the one who left.
 */
export function roundSeatRejection(
  state: TableState,
  seat: SeatNumber,
  phase: Phase,
): RejectReason | null {
  const { round } = state;
  if (
    round === null ||
    state.phase !== phase ||
    state.pendingShuffle !== null
  ) {
    return "wrongPhase";
  }
  if (!state.seats[seat]) {
    return "notSeated";
  }
  return round.departedSeats.includes(seat) ? "notYourTurn" : null;
}
