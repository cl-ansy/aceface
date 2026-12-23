import { lazy, Suspense, useRef } from "react";
import { useAtom, useAtomValue } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import { formatAmount } from "@/lib/currency";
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

/** Why you can't pay any of it back now, or null when you can. */
export function debtText({
  repayableCents,
  isSeated,
  isWalletKnown,
}: {
  repayableCents: number;
  isSeated: boolean;
  isWalletKnown: boolean;
}): string | null {
  if (isSeated) {
    return "Leave your seat to pay it back.";
  }
  if (!isWalletKnown) {
    return "Your credits are on their way back from the table.";
  }
  return repayableCents === 0
    ? "There’s nothing in your wallet to pay it back with."
    : null;
}

/** What you owe in markers, shown once you owe anything, and the dialog it opens to pay it back. */
export function DebtDialog() {
  const debtCents = useAtomValue(debtCentsAtom) ?? 0;
  const repayableCents = useAtomValue(repayableCentsAtom);
  const isSeated = useAtomValue(youAtom) !== null;
  const isWalletKnown = useAtomValue(isWalletKnownAtom);
  const [isOpen, setOpen] = useAtom(debtDialogAtom);
  const debtRef = useRef<HTMLButtonElement>(null);
  const text = debtText({ repayableCents, isSeated, isWalletKnown });
  return (
    <>
      {debtCents > 0 && (
        <Button
          ref={debtRef}
          variant="neutral"
          className="px-2 py-0"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span className="flex flex-col items-start leading-tight">
            <span className="text-text-muted text-xs font-normal">Debt</span>
            <span>{formatAmount(debtCents)}</span>
          </span>
        </Button>
      )}
      <Dialog open={isOpen} onOpenChange={setOpen}>
        <DialogContent
          className="max-w-sm"
          {...(text === null && { "aria-describedby": undefined })}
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
          <DialogTitle>Your debt: {formatAmount(debtCents)}</DialogTitle>
          {text !== null && <DialogDescription>{text}</DialogDescription>}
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
