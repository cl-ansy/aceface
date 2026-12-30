import { useAtomValue } from "jotai";

import { CURRENCY_NAME, formatAmount } from "@/lib/currency";
import { balanceCentsAtom } from "@/state/wallet";

const COIN_URL = "/assets/credits/coin.webp";
const COIN_PX = 30;

export default function Wallet() {
  const balanceCents = useAtomValue(balanceCentsAtom);
  if (balanceCents === null) {
    return null;
  }
  return (
    <span className="flex items-center gap-2">
      <span className="sr-only">Balance</span>
      <img
        src={COIN_URL}
        alt=""
        width={COIN_PX}
        height={COIN_PX}
        className="tight-corner:group-has-data-debt:size-6"
      />
      <span>{formatAmount(balanceCents)}</span>
      <span className="sr-only">{CURRENCY_NAME}</span>
    </span>
  );
}
