import { lazy, Suspense, useRef } from "react";
import { useAtom, useAtomValue } from "jotai";
import { LuChevronRight } from "react-icons/lu";

import { orLoadFailed } from "@/components/LoadFailed";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import { formatAmount, formatCredits } from "@/lib/currency";
import { focusBar } from "@/scene/blackjack/barFocus";
import {
  debtCentsAtom,
  debtDialogAtom,
  isWalletKnownAtom,
  repayableCentsAtom,
  youAtom,
} from "@/state/blackjackAtoms";

const RepaymentForm = lazy(
  orLoadFailed(() => import("@/scene/blackjack/RepaymentForm")),
);

/** How you pay back what you owe, or why you can't now. */
export function debtText({
  debtCents,
  repayableCents,
  isSeated,
  isWalletKnown,
}: {
  debtCents: number;
  repayableCents: number;
  isSeated: boolean;
  isWalletKnown: boolean;
}): string {
  const owed = `You owe ${formatCredits(debtCents)}.`;
  if (isSeated) {
    return `${owed} All your credits are at the table with you, so leave your seat to pay any of it back.`;
  }
  if (!isWalletKnown) {
    return `${owed} Your credits are on their way back from the table. You can pay once they’re in your wallet.`;
  }
  return repayableCents === 0
    ? `${owed} You have nothing in your wallet to pay it back with yet.`
    : `${owed} Winnings never go to it on their own, so pay back what you like, when you like.`;
}

/** What you owe in markers, shown once you owe anything, and the dialog it opens to pay it back. */
export function DebtDialog() {
  const debtCents = useAtomValue(debtCentsAtom) ?? 0;
  const repayableCents = useAtomValue(repayableCentsAtom);
  const isSeated = useAtomValue(youAtom) !== null;
  const isWalletKnown = useAtomValue(isWalletKnownAtom);
  const [isOpen, setOpen] = useAtom(debtDialogAtom);
  const debtRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      {debtCents > 0 && (
        <Button
          ref={debtRef}
          variant="neutral"
          className="gap-1 px-2 py-0"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span className="flex flex-col items-start leading-tight">
            <span className="text-text-muted text-xs font-normal">Debt</span>
            <span>{formatAmount(debtCents)}</span>
          </span>
          <LuChevronRight aria-hidden className="text-text-muted size-4" />
        </Button>
      )}
      <Dialog open={isOpen} onOpenChange={setOpen}>
        <DialogContent
          className="max-w-sm"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // Gone once you've paid it all back.
            if (debtRef.current === null) {
              focusBar();
            } else {
              debtRef.current.focus();
            }
          }}
        >
          <DialogTitle>Your debt</DialogTitle>
          <DialogDescription>
            {debtText({ debtCents, repayableCents, isSeated, isWalletKnown })}
          </DialogDescription>
          {repayableCents > 0 && (
            <Suspense
              fallback={
                <p role="status" className="text-text-muted text-sm">
                  Loading…
                </p>
              }
            >
              <RepaymentForm repayableCents={repayableCents} />
            </Suspense>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
