import { SESSION_ENDED_TEXT } from "@/lib/failureText";
import {
  SWITCH_FAILED,
  SWITCH_OBSTACLE_TEXT,
} from "@/scene/common/panels/tableText";
import type { Rejection, SentMessage } from "@/state/sending";

function isForBetting(sent: SentMessage | null): boolean {
  if (sent?.kind !== "act") {
    return false;
  }
  const { type } = sent.action;
  return type === "bet" || type === "withdrawBet" || type === "sitOut";
}

/** Why the table refused your action, short enough to take the title's place in the bar from `wide`, in two lines at most. Under that it has a plate of its own. */
export function rejectionText({
  reason,
  sent,
}: Pick<Rejection, "reason" | "sent">): string {
  switch (reason) {
    case "wrongPhase":
      return isForBetting(sent)
        ? "Bets are already locked."
        : "You can’t do that now.";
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
    case "tableBusy":
      return "The table’s busy. Try again.";
    case "handUnsettled":
      return "Your credits are still at a table.";
    case "noAnswer":
      return "No answer. Try again.";
    case "sessionEnded":
      return SESSION_ENDED_TEXT;
    case "switchFailed":
      return SWITCH_FAILED;
    case "lobbyFull":
      return "That lobby is full.";
    case "lobbyGone":
      return "That lobby isn’t open.";
    case "handInTheWay":
      return "Finish your round before you leave.";
    case "ballRolling":
      return SWITCH_OBSTACLE_TEXT[reason];
    case "tooLate":
      return "Too late for that.";
  }
}
