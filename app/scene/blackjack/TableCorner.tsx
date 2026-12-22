import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { CURRENCY_NAME, formatAmount } from "@/lib/currency";
import { balanceCentsAtom, debtCentsAtom } from "@/state/blackjackAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";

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
      <span className="flex items-baseline gap-1.5">
        <span className="sr-only">Balance</span>
        <span className="text-lg font-semibold">
          {formatAmount(balanceCents)}
        </span>
        <span className="text-text-muted soft-brutal:text-accent-text text-sm">
          {CURRENCY_NAME}
        </span>
      </span>
    </div>
  );
}

/** Opens the rules dialog on its Stats tab. */
function StatsButton() {
  const setTab = useSetAtom(rulesDialogAtom);
  return (
    <Button
      variant="neutral"
      className="px-3"
      aria-haspopup="dialog"
      onClick={() => setTab("stats")}
    >
      Stats
    </Button>
  );
}

/** Your debt, wallet and stats, in the corner across from the placard. */
export default function TableCorner() {
  const balanceCents = useAtomValue(balanceCentsAtom);
  const debtCents = useAtomValue(debtCentsAtom);
  if (balanceCents === null && !debtCents) {
    return null;
  }
  return (
    <div
      className="rounded-panel border-panel bg-surface shadow-panel
        pointer-events-auto flex items-center gap-2 p-2"
    >
      {/* Ahead of the wallet, so the first marker leaves the wallet where it was. */}
      <Debt />
      <Wallet />
      {/* Last, so a changing balance never moves it. */}
      <StatsButton />
    </div>
  );
}
