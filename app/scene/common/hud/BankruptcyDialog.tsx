import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogError,
  DialogKeys,
  DialogTitle,
} from "@/components/ui/Dialog";
import { formatCredits } from "@/lib/currency";
import { focusBar } from "@/lib/barFocus";
import { walletOutcomeText } from "@/scene/common/hud/walletText";
import { bankruptcyQuestionAtom, declareBankruptcyAtom } from "@/state/debt";
import { bankruptcyStatusAtom, canSendAtom } from "@/state/sending";

import { STARTING_GRANT_CENTS } from "../../../../apiContract.ts";

/** What bankruptcy does, before it's done. */
export const BANKRUPTCY_TEXT = `Clears your debt and starts you again with ${formatCredits(STARTING_GRANT_CENTS)}. Once a day.`;

const REFUSED_TEXT =
  "That didn’t go through. Check your balance and try again.";

/** Asks before you declare bankruptcy. */
export function BankruptcyDialog() {
  const [isAsked, setAsked] = useAtom(bankruptcyQuestionAtom);
  const status = useAtomValue(bankruptcyStatusAtom);
  const canSend = useAtomValue(canSendAtom);
  const declare = useSetAtom(declareBankruptcyAtom);
  const close = () => setAsked(false);
  const outcome = walletOutcomeText(status, REFUSED_TEXT);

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
        {outcome !== null && <DialogError>{outcome}</DialogError>}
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
