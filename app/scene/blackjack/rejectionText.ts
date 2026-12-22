import type { ServerRejectReason } from "@aceface/engine/blackjack";

/** Why the table refused your action, short enough to sit beside the bar's title on a phone. */
export function rejectionText(reason: ServerRejectReason): string {
  switch (reason) {
    case "wrongPhase":
      return "You can’t do that now.";
    case "notSeated":
      return "You’re not in that seat.";
    case "notYourTurn":
      return "It’s not your turn.";
    case "notAllowed":
      return "The rules don’t allow that.";
    case "betOutOfRange":
      return "That’s outside the limits.";
    case "insufficientBalance":
      return "Not enough credits for that.";
    case "seatTaken":
      return "That seat is taken.";
    case "seatLimit":
      return "You can’t take another seat.";
    case "balanceTooLow":
      return "You’re under the minimum bet.";
    case "signInRequired":
      return "Sign in to take a seat.";
    case "tableBusy":
      return "Someone’s sitting down. Try again.";
    case "handUnsettled":
      return "Your last hand isn’t over yet.";
  }
}
