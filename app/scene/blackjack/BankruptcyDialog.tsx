import { useState } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import { formatCredits } from "@/lib/currency";
import { focusBar } from "@/scene/blackjack/barFocus";
import {
  bankruptcyQuestionAtom,
  canSendAtom,
  debtCentsAtom,
  requestWalletAtom,
} from "@/state/blackjackAtoms";

/** What a bankruptcy leaves in the wallet. */
export const BANKRUPTCY_BALANCE_CENTS = 100_000;

/** What bankruptcy does, before it's done. */
export function bankruptcyText(debtCents: number): string {
  const fresh = formatCredits(BANKRUPTCY_BALANCE_CENTS);
  const effect =
    debtCents > 0
      ? `This clears your debt of ${formatCredits(debtCents)} and starts your wallet again at ${fresh}.`
      : `This starts your wallet again at ${fresh}.`;
  return `${effect} You can do it once a day, and a new day starts at midnight UTC.`;
}

/** Asks before you declare bankruptcy. */
export function BankruptcyDialog() {
  const [isOpen, setOpen] = useAtom(bankruptcyQuestionAtom);
  const [hasFailed, setFailed] = useState(false);
  const debtCents = useAtomValue(debtCentsAtom) ?? 0;
  const canSend = useAtomValue(canSendAtom);
  const requestWallet = useSetAtom(requestWalletAtom);

  function changeOpen(open: boolean) {
    setFailed(false);
    setOpen(open);
  }

  async function declare() {
    setFailed(false);
    if (await requestWallet({ kind: "bankruptcy" })) {
      changeOpen(false);
    } else {
      setFailed(true);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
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
        {hasFailed && (
          <p
            role="alert"
            className="rounded-control bg-negative text-negative-text px-2 py-1
              text-sm"
          >
            That didn’t go through. Check your balance and try again.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="neutral" onClick={() => changeOpen(false)}>
            Not now
          </Button>
          <Button disabled={!canSend} onClick={() => void declare()}>
            Declare bankruptcy
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
