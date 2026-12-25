import { useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { formatAmount } from "@/lib/currency";
import { HALVES } from "@/scene/blackjack/bar/ActionButtons";
import { TABLE_KEYS } from "@/scene/blackjack/bar/shortcuts";
import { sendIntentAtom } from "@/state/blackjackAtoms";

/** Your bet while betting is open: Withdraw takes it back. */
export function PlacedBet({
  betCents,
  canWithdraw,
}: {
  betCents: number;
  canWithdraw: boolean;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  return (
    <div className={HALVES}>
      {/* Never where Bet was, or a double tap on Bet would take it back. */}
      <Button
        variant="side"
        shortcut={TABLE_KEYS.withdrawBet}
        disabled={!canWithdraw}
        onClick={() => sendIntent({ type: "withdrawBet" })}
      >
        Withdraw
      </Button>
      <div
        className="caps text-action-phone bar:text-action pb-lip flex
          items-center justify-center gap-2"
      >
        <span className="text-text-muted text-side-phone bar:text-state">
          Your bet
        </span>
        {formatAmount(betCents)}
      </div>
    </div>
  );
}
