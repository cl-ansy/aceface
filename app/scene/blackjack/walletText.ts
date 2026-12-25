import { SESSION_ENDED_TEXT } from "@/lib/failureText";
import type { WalletRequestStatus } from "@/state/blackjackAtoms";

/** What came of the last try at the wallet, or null while there's nothing to say. */
export function walletOutcomeText(
  status: WalletRequestStatus | null,
  refusedText: string,
): string | null {
  switch (status) {
    case "unanswered":
      return "No answer yet. Try again.";
    case "sessionEnded":
      return SESSION_ENDED_TEXT;
    case "refused":
      return refusedText;
    case "sent":
    case null:
      return null;
  }
}
