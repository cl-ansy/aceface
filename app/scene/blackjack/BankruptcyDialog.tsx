import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import { STARTING_BALANCE_CENTS } from "@/connection/LocalTable";
import { formatCredits } from "@/lib/currency";
import { focusBar } from "@/scene/blackjack/barFocus";
import {
  bankruptcyQuestionAtom,
  bankruptcyStatusAtom,
  canSendAtom,
  debtCentsAtom,
  declareBankruptcyAtom,
} from "@/state/blackjackAtoms";
import type { WalletRequestStatus } from "@/state/blackjackAtoms";

/** What bankruptcy does, before it's done. */
export function bankruptcyText(debtCents: number): string {
  return `This clears the ${formatCredits(debtCents)} you owe. You start again with ${formatCredits(STARTING_BALANCE_CENTS)}. You can do it once a day, and a new day starts at midnight UTC.`;
}

/** What came of the last try, or null while there's nothing to say. */
export function bankruptcyOutcomeText(
  status: WalletRequestStatus | null,
): string | null {
  switch (status) {
    case "unanswered":
      return "No answer yet. Try again.";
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
  const debtCents = useAtomValue(debtCentsAtom) ?? 0;
  const canSend = useAtomValue(canSendAtom);
  const declare = useSetAtom(declareBankruptcyAtom);
  const close = () => setAsked(false);
  const outcome = bankruptcyOutcomeText(status);

  return (
    <Dialog open={isAsked} onOpenChange={close}>
      <DialogContent
        className="max-w-sm"
        onCloseAutoFocus={(event) => {
          // The button that opened this is gone once you're no longer broke.
          event.preventDefault();
          focusBar();
        }}
      >
        <DialogTitle>Declare bankruptcy?</DialogTitle>
        <DialogDescription>{bankruptcyText(debtCents)}</DialogDescription>
        {outcome !== null && (
          <p
            role="alert"
            className="rounded-control bg-negative text-negative-text px-2 py-1
              text-sm"
          >
            {outcome}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="neutral" onClick={close}>
            Not now
          </Button>
          <Button disabled={!canSend} onClick={() => declare()}>
            {status === "unanswered" ? "Try again" : "Declare bankruptcy"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
