import { MARKER_CENTS } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { formatAmount, formatCredits } from "@/lib/currency";
import { KeyHint } from "@/scene/blackjack/actions/ActionButtons";
import { MARKER_KEY } from "@/scene/blackjack/shortcuts";

/** In place of the bet while you're broke: why you can't bet, and a marker to take. */
export function MarkerOffer({
  disabled,
  onTake,
}: {
  disabled: boolean;
  onTake: () => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <p className="text-text-muted min-w-0 flex-1 text-sm">
        {`You’re under the table’s minimum. A marker lends you ${formatCredits(MARKER_CENTS)}, which you owe until you pay it back.`}
      </p>
      <Button
        className="h-12 shrink-0 px-4 py-0 text-base sm:h-14"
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
  );
}
