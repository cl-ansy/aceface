import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogKeys,
  DialogTitle,
} from "@/components/ui/Dialog";
import { formatCredits } from "@/lib/currency";
import { SESSION_ENDED_TEXT } from "@/lib/failureText";
import { focusBar } from "@/scene/blackjack/barFocus";
import {
  bankruptcyQuestionAtom,
  bankruptcyStatusAtom,
  canSendAtom,
  declareBankruptcyAtom,
} from "@/state/blackjackAtoms";
import type { WalletRequestStatus } from "@/state/blackjackAtoms";

import { STARTING_GRANT_CENTS } from "../../../apiContract.ts";

/** What bankruptcy does, before it's done. */
export const BANKRUPTCY_TEXT = `Clears your debt and starts you again with ${formatCredits(STARTING_GRANT_CENTS)}. Once a day.`;

/** What came of the last try, or null while there's nothing to say. */
export function bankruptcyOutcomeText(
  status: WalletRequestStatus | null,
): string | null {
  switch (status) {
    case "unanswered":
      return "No answer yet. Try again.";
    case "sessionEnded":
      return SESSION_ENDED_TEXT;
    case "refused":
      return "That didn’t go through. Check your balance and try again.";
    case "sent":
    case null:
      return null;
  }
}

/** Asks before you declare bankruptcy. */
export function BankruptcyDialog() {
  const [isAsked, setAsked] = useAtom(bankruptcyQuestionAtom);
  const status = useAtomValue(bankruptcyStatusAtom);
  const canSend = useAtomValue(canSendAtom);
  const declare = useSetAtom(declareBankruptcyAtom);
  const close = () => setAsked(false);
  const outcome = bankruptcyOutcomeText(status);

  return (
    <Dialog open={isAsked} onOpenChange={close}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          // The button that opened this is gone once you're no longer broke.
          event.preventDefault();
          focusBar();
        }}
      >
        <DialogTitle>Declare bankruptcy?</DialogTitle>
        <DialogDescription>{BANKRUPTCY_TEXT}</DialogDescription>
        {outcome !== null && (
          <p role="alert" className="text-error mt-2">
            {outcome}
          </p>
        )}
        <DialogKeys>
          <Button variant="side" onClick={close}>
            Not now
          </Button>
          <Button disabled={!canSend} onClick={() => declare()}>
            {status === "unanswered" ? "Try again" : "Declare"}
          </Button>
        </DialogKeys>
      </DialogContent>
    </Dialog>
  );
}
