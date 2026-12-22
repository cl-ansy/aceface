import { MARKER_CENTS } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { formatAmount, formatCredits } from "@/lib/currency";
import { KeyHint } from "@/scene/blackjack/actions/ActionButtons";
import { MARKER_KEY } from "@/scene/blackjack/shortcuts";
import type { BankruptcyOffer } from "@/state/blackjackAtoms";

const BUTTON = "h-12 px-4 py-0 text-base sm:h-14";

/** In place of the bet while you're broke: why you can't bet, a marker to take, and bankruptcy or how to get to it. */
export function MarkerOffer({
  disabled,
  bankruptcy,
  onTake,
  onBankruptcy,
}: {
  disabled: boolean;
  bankruptcy: BankruptcyOffer;
  onTake: () => void;
  onBankruptcy: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <p className="text-text-muted min-w-0 flex-1 text-sm">
        {`You’re under the table’s minimum. A marker lends you ${formatCredits(MARKER_CENTS)}, which you owe until you pay it back.`}
        {bankruptcy === "afterLeaving" &&
          " Or leave your seat to declare bankruptcy."}
      </p>
      <div className="flex shrink-0 flex-wrap gap-2 *:flex-1">
        {bankruptcy === "open" && (
          <Button
            variant="neutral"
            className={BUTTON}
            disabled={disabled}
            onClick={onBankruptcy}
          >
            Bankruptcy
          </Button>
        )}
        <Button
          className={BUTTON}
          aria-keyshortcuts={MARKER_KEY}
          disabled={disabled}
          onClick={onTake}
        >
          Take a marker · {formatAmount(MARKER_CENTS)}
          <KeyHint
            letter={MARKER_KEY}
            className="game-night:bg-accent-text game-night:text-accent"
          />
        </Button>
      </div>
    </div>
  );
}
