import type { PublicView, SeatNumber } from "@aceface/engine/blackjack";

const PLACE_A_BET = "Place a bet";
const DEALING = "Dealing";

function bettingTitle({ seats }: PublicView, seat: SeatNumber): string {
  const you = seats[seat];
  const betCents = you?.betCents ?? null;
  if (betCents !== null) {
    // Bets lock once everyone has bet or sat out.
    return "Waiting for other bets";
  }
  return you?.satOut === true ? "Sitting out" : PLACE_A_BET;
}

/** What the round is waiting for, for the player at this seat. `isRoundOpen` is false until the deal has landed. */
export function roundTitle(
  view: PublicView,
  seat: SeatNumber,
  isRoundOpen: boolean,
): string {
  const { phase, round, lastRound } = view;
  if (phase === "betting") {
    return bettingTitle(view, seat);
  }
  if (round === null) {
    return lastRound === null ? PLACE_A_BET : "Round over";
  }
  // A departed seat's hands belong to the player who left it.
  const yours = round.departedSeats.includes(seat)
    ? []
    : round.hands.filter((hand) => hand.seat === seat);
  if (yours.length === 0) {
    return "You can bet next round";
  }
  switch (phase) {
    case "insurance":
      return round.insurance.some(
        (offer) => offer.seat === seat && offer.answer === "pending",
      )
        ? "Insurance"
        : "Waiting for other players";
    case "playing":
      if (!isRoundOpen) {
        return DEALING;
      }
      return yours.some((hand) => hand.status === "acting")
        ? "Your move"
        : "Another player’s turn";
    case "dealerPlay":
      return "Dealer’s turn";
    case "waiting":
    case "dealing":
      return DEALING;
  }
}
