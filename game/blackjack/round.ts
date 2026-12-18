import type { Context } from "./draft.ts";
import type { SeatNumber } from "./rules.ts";

export function startRound(
  context: Context,
  bets: ReadonlyArray<{ seat: SeatNumber; betCents: number }>,
): void {
  const { state } = context;
  state.round = {
    dealer: [],
    holeCardRevealed: false,
    hands: bets.map(({ seat, betCents }, id) => ({
      id,
      seat,
      cards: [],
      betCents,
      fromSplit: false,
      doubled: false,
      drawPending: false,
      status: "waiting",
      settlement: null,
    })),
    insurance: [],
    departedSeats: [],
  };
  state.phase = "dealing";
}
