import type { RejectReason } from "@aceface/engine/blackjack";

/** Why the table refused your action, short enough to sit beside the bar's title on a phone. */
export function rejectionText(reason: RejectReason): string {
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
  }
}
