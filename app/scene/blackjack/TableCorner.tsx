import { useAtomValue, useSetAtom } from "jotai";
import { LuUser } from "react-icons/lu";

import symbolUrl from "/brand/gambaly-symbol.svg";
import { Button } from "@/components/ui/Button";
import { CURRENCY_NAME, formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { DebtDialog } from "@/scene/blackjack/DebtDialog";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import {
  balanceCentsAtom,
  debtCentsAtom,
  linkNoticeAtom,
} from "@/state/blackjackAtoms";

function Wallet() {
  const balanceCents = useAtomValue(balanceCentsAtom);
  if (balanceCents === null) {
    return null;
  }
  return (
    <div
      className="rounded-control border-control bg-surface-raised
        soft-brutal:bg-accent soft-brutal:text-accent-text flex h-10
        items-center px-3"
    >
      <span className="flex items-center gap-1">
        <span className="sr-only">Balance</span>
        <span
          aria-hidden
          className="h-4.5 w-4 bg-current mask-contain mask-center
            mask-no-repeat"
          style={{ maskImage: `url("${symbolUrl}")` }}
        />
        <span className="text-lg font-semibold">
          {formatAmount(balanceCents)}
        </span>
        <span className="sr-only">{CURRENCY_NAME}</span>
      </span>
    </div>
  );
}

function AccountButton() {
  const setDialogOpen = useSetAtom(accountDialogAtom);
  return (
    <Button
      variant="neutral"
      size="icon"
      aria-label="Account"
      aria-haspopup="dialog"
      className="shadow-panel pointer-events-auto h-auto min-h-10 shrink-0
        sm:w-auto sm:px-3 pointer-coarse:min-w-11"
      onClick={(event) => {
        // Safari doesn't focus a clicked button, and the dialog gives focus
        // back to whatever had it.
        event.currentTarget.focus();
        setDialogOpen(true);
      }}
    >
      <LuUser aria-hidden className="size-5" />
      <span className="max-sm:hidden">Account</span>
    </Button>
  );
}

/** Your debt and wallet, whether the link to the table is down, and your account, in the corner across from the placard. */
export default function TableCorner() {
  const balanceCents = useAtomValue(balanceCentsAtom);
  const debtCents = useAtomValue(debtCentsAtom);
  const isReconnecting = useAtomValue(linkNoticeAtom) === "reconnecting";
  const hasAccount = useAtomValue(accountAtom) !== null;
  const hasMoney = balanceCents !== null || Boolean(debtCents);
  return (
    <div className="relative flex shrink-0 gap-2">
      <div
        className={
          hasMoney || isReconnecting
            ? `rounded-panel border-panel bg-surface shadow-panel
              pointer-events-auto flex items-center gap-2 p-2`
            : "sr-only"
        }
      >
        {/* Always here, since a screen reader only reads changes to a live
            region it already knows. First in the row, which grows to the left,
            so it moves nothing else. A phone's row has no room for it, so there
            it hangs below the corner, beside the placard. */}
        <div
          role="status"
          className={cn(
            `rounded-control bg-negative text-negative-text px-2 py-1 text-sm
            font-semibold empty:sr-only`,
            hasMoney &&
              `max-sm:border-panel max-sm:shadow-panel max-sm:absolute
              max-sm:top-full max-sm:right-0 max-sm:mt-2`,
          )}
        >
          {isReconnecting && "Reconnecting"}
        </div>
        {/* Ahead of the wallet, so the first marker leaves the wallet where it was. */}
        <DebtDialog />
        <Wallet />
      </div>
      {hasAccount && <AccountButton />}
    </div>
  );
}
