import { useAtomValue } from "jotai";

import symbolUrl from "/brand/gambaly-symbol.svg";
import { CURRENCY_NAME, formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { DebtDialog } from "@/scene/blackjack/DebtDialog";
import {
  balanceCentsAtom,
  debtCentsAtom,
  linkNoticeAtom,
} from "@/state/blackjackAtoms";
import type { LinkNotice } from "@/state/blackjackAtoms";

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

const LINK_NOTICES: Readonly<
  Record<LinkNotice, { readonly text: string; readonly tone: string }>
> = {
  connecting: { text: "Connecting", tone: "bg-surface-raised text-text" },
  reconnecting: {
    text: "Reconnecting",
    tone: "bg-negative text-negative-text",
  },
};

/** Your debt and wallet, in the corner across from the placard, and whether there's no link to the table. */
export default function TableCorner() {
  const balanceCents = useAtomValue(balanceCentsAtom);
  const debtCents = useAtomValue(debtCentsAtom);
  const linkNotice = useAtomValue(linkNoticeAtom);
  const hasMoney = balanceCents !== null || Boolean(debtCents);
  return (
    <div
      className={
        hasMoney || linkNotice !== null
          ? `rounded-panel border-panel bg-surface shadow-panel
            pointer-events-auto relative flex items-center gap-2 p-2`
          : "sr-only"
      }
    >
      {/* Always here, since a screen reader only reads changes to a live
          region it already knows. First in the row, which grows to the left,
          so it moves neither the debt nor the wallet. A phone's row has no
          room for all three, so there it hangs below, beside the placard. */}
      <div
        role="status"
        className={cn(
          "rounded-control px-2 py-1 text-sm font-semibold empty:sr-only",
          hasMoney &&
            `max-sm:border-panel max-sm:shadow-panel max-sm:absolute
            max-sm:top-full max-sm:right-0 max-sm:mt-2`,
          linkNotice !== null && LINK_NOTICES[linkNotice].tone,
        )}
      >
        {linkNotice !== null && LINK_NOTICES[linkNotice].text}
      </div>
      {/* Ahead of the wallet, so the first marker leaves the wallet where it was. */}
      <DebtDialog />
      <Wallet />
    </div>
  );
}
