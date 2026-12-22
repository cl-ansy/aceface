import { useAtomValue } from "jotai";

import symbolUrl from "/brand/gambaly-symbol.svg";
import { CURRENCY_NAME, formatAmount } from "@/lib/currency";
import {
  balanceCentsAtom,
  debtCentsAtom,
  showsReconnectingAtom,
} from "@/state/blackjackAtoms";

/** What you owe in markers, shown once you owe anything. */
function Debt() {
  const debtCents = useAtomValue(debtCentsAtom);
  if (debtCents === null || debtCents === 0) {
    return null;
  }
  return (
    <div className="flex h-10 flex-col justify-center px-1 leading-tight">
      <span className="text-text-muted text-xs">Debt</span>
      <span className="text-sm font-semibold">{formatAmount(debtCents)}</span>
    </div>
  );
}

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

/** Your debt and wallet, in the corner across from the placard, and whether the link to the table is down. */
export default function TableCorner() {
  const balanceCents = useAtomValue(balanceCentsAtom);
  const debtCents = useAtomValue(debtCentsAtom);
  const showsReconnecting = useAtomValue(showsReconnectingAtom);
  const isEmpty = balanceCents === null && !debtCents && !showsReconnecting;
  return (
    <div
      className={
        isEmpty
          ? "sr-only"
          : `rounded-panel border-panel bg-surface shadow-panel
            pointer-events-auto flex items-center gap-2 p-2`
      }
    >
      {/* Always here, since a screen reader only reads changes to a live
          region it already knows. First in the row, which grows to the left,
          so it moves neither the debt nor the wallet. */}
      <div
        role="status"
        className="rounded-control bg-negative text-negative-text px-2 py-1
          text-sm font-semibold empty:sr-only"
      >
        {showsReconnecting && "Reconnecting"}
      </div>
      {/* Ahead of the wallet, so the first marker leaves the wallet where it was. */}
      <Debt />
      <Wallet />
    </div>
  );
}
