import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogError,
  DialogKeys,
  DialogTitle,
} from "@/components/ui/Dialog";
import { formatAmount, formatCredits } from "@/lib/currency";
import { focusBar } from "@/lib/barFocus";
import { walletOutcomeText } from "@/scene/common/hud/walletText";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import { bankruptcyQuestionAtom, declareBankruptcyAtom } from "@/state/debt";
import { bankruptcyStatusAtom, canSendAtom } from "@/state/sending";

import { STARTING_GRANT_CENTS } from "../../../../apiContract.ts";

/** What bankruptcy does, before it's done. */
export const BANKRUPTCY_TEXT = `Clears your debt and starts you again with ${formatCredits(STARTING_GRANT_CENTS)}. Once a day.`;

const GUEST_TEXT = `Clears your debt and starts you again with ${formatCredits(STARTING_GRANT_CENTS)}, once a day. Creating an account also clears it and gets you back to ${formatAmount(STARTING_GRANT_CENTS)}.`;

const REFUSED_TEXT =
  "That didn’t go through. Check your balance and try again.";

/** Asks before you declare bankruptcy. */
export function BankruptcyDialog() {
  const [isAsked, setAsked] = useAtom(bankruptcyQuestionAtom);
  const status = useAtomValue(bankruptcyStatusAtom);
  const canSend = useAtomValue(canSendAtom);
  const declare = useSetAtom(declareBankruptcyAtom);
  const isGuest = useAtomValue(accountAtom)?.email === null;
  const setAccountDialog = useSetAtom(accountDialogAtom);
  const store = useStore();
  const close = () => setAsked(false);
  const outcome = walletOutcomeText(status, REFUSED_TEXT);

  return (
    <Dialog open={isAsked} onOpenChange={close}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          // The button that opened this is gone once you're no longer broke.
          event.preventDefault();
          if (!store.get(accountDialogAtom)) {
            focusBar();
          }
        }}
      >
        <DialogTitle>Declare bankruptcy?</DialogTitle>
        <DialogDescription>
          {isGuest ? GUEST_TEXT : BANKRUPTCY_TEXT}
        </DialogDescription>
        {outcome !== null && <DialogError>{outcome}</DialogError>}
        <DialogKeys>
          <Button variant="side" onClick={close}>
            Not now
          </Button>
          <Button disabled={!canSend} onClick={() => declare()}>
            {status === "unanswered" ? "Try again" : "Declare"}
          </Button>
        </DialogKeys>
        {isGuest && (
          <Button
            variant="link"
            size="link"
            className="mt-2 self-start"
            onClick={() => {
              close();
              setAccountDialog(true);
            }}
          >
            Create an account instead
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
