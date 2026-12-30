import { Suspense, useRef } from "react";
import { useAtom, useAtomValue } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import { formatAmount } from "@/lib/currency";
import { focusBar } from "@/lib/barFocus";
import { debtDialogAtom, repayableCentsAtom } from "@/state/debt";
import { heldSeatAtom } from "@/state/game";
import {
  debtCentsAtom,
  isWalletKnownAtom,
  moneyElsewhereAtom,
} from "@/state/wallet";

const RepaymentForm = orLoadFailed(
  () => import("@/scene/common/panels/RepaymentForm"),
);

const MARKER_TEXT =
  "A marker adds the same to your credits and your debt, so your net worth doesn’t change.";

/** Why you can't pay any of it back now, or null when you can. */
export function debtText({
  repayableCents,
  isSeated,
  isWalletKnown,
  isMoneyElsewhere,
}: {
  repayableCents: number;
  isSeated: boolean;
  isWalletKnown: boolean;
  isMoneyElsewhere: boolean;
}): string | null {
  if (isSeated) {
    return "Leave your seat to pay it back.";
  }
  if (isMoneyElsewhere) {
    return "Your credits are at another table. Leave it to pay this back.";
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
  const isSeated = useAtomValue(heldSeatAtom) !== null;
  const isWalletKnown = useAtomValue(isWalletKnownAtom);
  const isMoneyElsewhere = useAtomValue(moneyElsewhereAtom) !== null;
  const [isOpen, setOpen] = useAtom(debtDialogAtom);
  const debtRef = useRef<HTMLButtonElement>(null);
  const text = debtText({
    repayableCents,
    isSeated,
    isWalletKnown,
    isMoneyElsewhere,
  });
  return (
    <>
      {debtCents > 0 && (
        <button
          ref={debtRef}
          type="button"
          className="caps text-side-phone text-error focus-visible:focus-ring
            border-line mr-3 -ml-3 flex h-12 min-w-11 items-center
            justify-center border-r-2 px-3 -outline-offset-3!"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span className="sr-only">Debt </span>
          {formatAmount(debtCents)}
        </button>
      )}
      <Dialog open={isOpen} onOpenChange={setOpen}>
        <DialogContent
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
          <DialogDescription>
            {text !== null && `${text} `}
            {MARKER_TEXT}
          </DialogDescription>
          {repayableCents > 0 && (
            <Suspense
              fallback={
                <p role="status" className="text-text-muted">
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
