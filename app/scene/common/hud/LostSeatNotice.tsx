import { useAtomValue } from "jotai";

import { isLostSeatShownAtom } from "@/state/lostSeat";

/** Says the table took your seat. */
export function LostSeatNotice() {
  const isShown = useAtomValue(isLostSeatShownAtom);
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
