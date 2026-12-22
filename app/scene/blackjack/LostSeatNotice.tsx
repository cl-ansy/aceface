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
    : `${reason} Your credits went back to your wallet.`;
}

/** Says the table took your seat, on a line of its own, since it's too long to sit beside the bar's title. */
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
      className="w-0 min-w-full text-sm font-semibold empty:sr-only"
    >
      {isShown && lostSeatText(lostSeat.balanceCents)}
    </div>
  );
}
