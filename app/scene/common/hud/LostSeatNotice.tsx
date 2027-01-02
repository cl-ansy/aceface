import { useAtomValue } from "jotai";

import { isTablePausedAtom } from "@/state/lobby";
import { isLostSeatShownAtom } from "@/state/lostSeat";
import { pageVisibleAtom } from "@/state/pageVisibility";

/** Says the table is paused, or that it took your seat. */
export function LostSeatNotice() {
  const isLostSeatShown = useAtomValue(isLostSeatShownAtom);
  const isPaused = useAtomValue(isTablePausedAtom);
  const isPageVisible = useAtomValue(pageVisibleAtom);
  return (
    <div
      role="status"
      className="max-bar:px-1 max-bar:pb-1.5 bar:pb-lip bar:text-center
        bar:text-body-large empty:sr-only"
    >
      {isPaused
        ? isPageVisible && "The table is paused. You can’t bet until it’s back."
        : isLostSeatShown && "You lost your seat for not betting."}
    </div>
  );
}
