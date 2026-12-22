import { useAtomValue } from "jotai";

import symbolUrl from "/brand/gambaly-symbol.svg";
import wordmarkUrl from "/brand/gambaly-wordmark-ink.svg";
import { CURRENCY_NAME, formatAmount } from "@/lib/currency";
import { balanceCentsAtom, debtCentsAtom } from "@/state/blackjackAtoms";

/** The name in the theme's text colour. A phone hasn't the width for it. */
function Wordmark() {
  return (
    <span
      role="img"
      aria-label="Gambaly"
      className="bg-text mx-1 hidden h-3.5 w-24 mask-contain mask-center
        mask-no-repeat sm:block"
      style={{ maskImage: `url("${wordmarkUrl}")` }}
    />
  );
}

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
      <span className="flex items-center gap-1.5">
        <span className="sr-only">Balance</span>
        <span
          aria-hidden
          className="h-6 w-5 bg-current mask-contain mask-center mask-no-repeat"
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

/** The name, your debt and your wallet, in the corner across from the placard. */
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
      <Wordmark />
      {/* Ahead of the wallet, so the first marker leaves the wallet where it was. */}
      <Debt />
      <Wallet />
    </div>
  );
}
