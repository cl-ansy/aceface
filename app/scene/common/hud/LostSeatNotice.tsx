import { useAtomValue } from "jotai";

import { isBrokeAtom } from "@/state/debt";
import { heldSeatAtom } from "@/state/game";
import { pageVisibleAtom } from "@/state/pageVisibility";
import { lostSeatAtom, stoppedStatusAtom } from "@/state/table";
import { moneyElsewhereAtom } from "@/state/wallet";

/** Says the table took your seat, unless the bar has more to say about your credits. */
export function LostSeatNotice() {
  const hasLostSeat = useAtomValue(lostSeatAtom);
  const isSeated = useAtomValue(heldSeatAtom) !== null;
  const isStopped = useAtomValue(stoppedStatusAtom) !== null;
  const isBroke = useAtomValue(isBrokeAtom);
  const isMoneyElsewhere = useAtomValue(moneyElsewhereAtom) !== null;
  // Filled in as you come back to the tab, which is when a screen reader
  // reads it.
  const isPageVisible = useAtomValue(pageVisibleAtom);
  const isShown =
    hasLostSeat &&
    !isSeated &&
    !isStopped &&
    !isBroke &&
    !isMoneyElsewhere &&
    isPageVisible;
  return (
    <div
      role="status"
      className="max-bar:px-1 max-bar:pb-1.5 bar:pb-lip bar:text-center
        bar:text-body-large empty:sr-only"
    >
      {isShown && "You lost your seat for not betting."}
    </div>
  );
}
