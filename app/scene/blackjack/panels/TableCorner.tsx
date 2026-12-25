import { useAtomValue } from "jotai";

import { CURRENCY_NAME, formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { DebtDialog } from "@/scene/blackjack/panels/DebtDialog";
import TableMenu from "@/scene/blackjack/panels/TableMenu";
import { balanceCentsAtom, linkNoticeAtom } from "@/state/blackjackAtoms";

const COIN_URL = "/assets/credits/coin.webp";
const COIN_PX = 30;

function Wallet() {
  const balanceCents = useAtomValue(balanceCentsAtom);
  if (balanceCents === null) {
    return null;
  }
  return (
    <span className="flex items-center gap-2">
      <span className="sr-only">Balance</span>
      <img src={COIN_URL} alt="" width={COIN_PX} height={COIN_PX} />
      <span>{formatAmount(balanceCents)}</span>
      <span className="sr-only">{CURRENCY_NAME}</span>
    </span>
  );
}

/** Your debt, your wallet and the menu, flush in the corner across from the wordmark, and whether the link to the table is down. */
export default function TableCorner() {
  const isReconnecting = useAtomValue(linkNoticeAtom) === "reconnecting";
  return (
    <div className="flex shrink-0 flex-col items-end">
      <div
        className="caps text-state bg-surface pointer-events-auto flex
          items-center pt-[env(safe-area-inset-top)]
          pr-[env(safe-area-inset-right)] pl-3"
      >
        {/* Ahead of the wallet, so the first marker leaves the wallet where it was. */}
        <DebtDialog />
        <Wallet />
        <TableMenu />
      </div>
      {/* Always here, since a screen reader only reads changes to a live
          region it already knows. */}
      <div
        role="status"
        className={cn(
          `caps text-side-phone text-error bg-surface border-line
          pointer-events-auto flex h-9 items-center border-t-2 px-4`,
          !isReconnecting && "sr-only",
        )}
      >
        {isReconnecting && "Reconnecting"}
      </div>
    </div>
  );
}
