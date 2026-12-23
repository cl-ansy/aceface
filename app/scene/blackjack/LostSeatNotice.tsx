import { useAtomValue } from "jotai";

import {
  lostSeatAtom,
  stoppedStatusAtom,
  youAtom,
} from "@/state/blackjackAtoms";
import { pageVisibleAtom } from "@/state/pageVisibility";

/** Why the table took your seat, and where what you had there went. */
export function lostSeatText(balanceCents: number): string {
  const reason = "You lost your seat for not betting.";
  return balanceCents === 0
    ? reason
    : `${reason} Your credits are back in your wallet.`;
}

/** Says the table took your seat, over the bar's controls. */
export function LostSeatNotice() {
  const lostSeat = useAtomValue(lostSeatAtom);
  const isSeated = useAtomValue(youAtom) !== null;
  const isStopped = useAtomValue(stoppedStatusAtom) !== null;
  // Filled in as you come back to the tab, which is when a screen reader
  // reads it.
  const isPageVisible = useAtomValue(pageVisibleAtom);
  const isShown = lostSeat !== null && !isSeated && !isStopped && isPageVisible;
  return (
    <div
      role="status"
      className="max-bar:px-1 max-bar:pb-1.5 bar:pb-1.5 bar:text-center
        bar:text-body-large empty:sr-only"
    >
      {isShown && lostSeatText(lostSeat.balanceCents)}
    </div>
  );
}
