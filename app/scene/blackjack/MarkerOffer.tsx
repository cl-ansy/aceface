import { MARKER_CENTS } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { formatCredits } from "@/lib/currency";
import { KeyHint } from "@/scene/blackjack/actions/ActionButtons";
import { NoticeRow } from "@/scene/blackjack/NoticeRow";
import { MARKER_KEY } from "@/scene/blackjack/shortcuts";
import type { SideAction } from "@/scene/blackjack/SeatStrip";
import type { BankruptcyOffer } from "@/state/blackjackAtoms";

/** In place of the bet while you're broke: a marker to take, and how to get to bankruptcy. */
export function MarkerOffer({
  disabled,
  bankruptcy,
  sideActions,
  onTake,
}: {
  disabled: boolean;
  bankruptcy: BankruptcyOffer;
  /** Bankruptcy, on a phone while it's offered. */
  sideActions: ReadonlyArray<SideAction>;
  onTake: () => void;
}) {
  return (
    <NoticeRow
      sideActions={sideActions}
      text={
        <p>
          Take a marker for a loan of {formatCredits(MARKER_CENTS)}.
          {bankruptcy === "afterLeaving" &&
            " To declare bankruptcy, leave your seat."}
        </p>
      }
    >
      <Button
        aria-keyshortcuts={MARKER_KEY}
        disabled={disabled}
        onClick={onTake}
      >
        Take a marker
        <KeyHint letter={MARKER_KEY} />
      </Button>
    </NoticeRow>
  );
}
