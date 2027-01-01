import { useAtomValue } from "jotai";

import { assetPath } from "@/lib/assets";
import { CURRENCY_NAME, formatAmount } from "@/lib/currency";
import { balanceCentsAtom } from "@/state/wallet";

const COIN_URL = assetPath("credits/coin.webp");
const COIN_PX = 30;

export function Balance({ cents }: { cents: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="sr-only">Balance</span>
      <img src={COIN_URL} alt="" width={COIN_PX} height={COIN_PX} />
      <span>{formatAmount(cents)}</span>
      <span className="sr-only">{CURRENCY_NAME}</span>
    </span>
  );
}

export default function Wallet() {
  const balanceCents = useAtomValue(balanceCentsAtom);
  return balanceCents === null ? null : <Balance cents={balanceCents} />;
}
