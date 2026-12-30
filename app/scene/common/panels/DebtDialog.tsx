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
          // With a debt a narrow phone has no room for the coin of the wallet, which comes next.
          className="caps focus-visible:focus-ring border-line
            tight-corner:mr-1.5 tight-corner:px-1.5
            tight-corner:[&+*>img]:hidden mr-3 -ml-3 flex h-12 items-center
            gap-1.5 border-r-2 px-3 -outline-offset-3!"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span className="text-text-muted text-heading">Debt</span>
          {formatAmount(debtCents)}
        </button>
      )}
      <Dialog open={isOpen} onOpenChange={setOpen}>
        <DialogContent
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
