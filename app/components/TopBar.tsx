import { useAtomValue } from "jotai";

import { CURRENCY_NAME, formatAmount } from "@/lib/currency";
import RulesDialog from "@/scene/blackjack/RulesDialog";
import { balanceCentsAtom } from "@/state/blackjackAtoms";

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

/** The name, then the table's controls and your wallet at the right. */
export default function TopBar() {
  return (
    <header
      className="rounded-panel border-panel bg-surface shadow-panel
        pointer-events-auto flex h-14 shrink-0 items-center gap-4 px-4"
    >
      <span className="text-xl font-bold">AceFace</span>
      <div className="ml-auto flex items-center gap-2">
        <RulesDialog />
        <Wallet />
      </div>
    </header>
  );
}
