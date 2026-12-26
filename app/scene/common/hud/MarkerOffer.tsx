import { MARKER_CENTS } from "@aceface/engine";

import { Button } from "@/components/ui/Button";
import { formatCredits } from "@/lib/currency";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import type { SideAction } from "@/scene/common/hud/sideAction";
import { MARKER_KEY } from "@/scene/common/hud/tableKeys";
import type { BankruptcyOffer } from "@/state/debt";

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
      <Button shortcut={MARKER_KEY} disabled={disabled} onClick={onTake}>
        Take a marker
      </Button>
    </NoticeRow>
  );
}
