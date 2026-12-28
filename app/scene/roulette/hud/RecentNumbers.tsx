import { useAtomValue, useSetAtom } from "jotai";

import { cn } from "@/lib/utils";
import {
  RECENT_NUMBER_HEIGHT_PX,
  RECENT_NUMBERS_PX,
} from "@/scene/roulette/camera/views";
import { PocketCell } from "@/scene/roulette/hud/PocketCell";
import { SPIN_HISTORY } from "@/scene/roulette/panels/SpinHistory";
import { pastPocketsAtom } from "@/state/rouletteAtoms";
import { spinHistoryDialogAtom } from "@/state/spinHistoryDialogAtom";

export const MAX_COUNT = 10;
/** The rest show from `bar`. */
export const PHONE_COUNT = 8;

/** As many whole numbers as a short screen has room for above the keys, in the row `Roulette` gives the lists. */
const FITTED_HEIGHT = `round(down, 100cqh, ${RECENT_NUMBER_HEIGHT_PX}px)`;

/** Where the ball has landed, newest at the top. Pressing it opens the rest. A squarish window has no room for it. */
export function RecentNumbers() {
  const pockets = useAtomValue(pastPocketsAtom);
  const setHistoryOpen = useSetAtom(spinHistoryDialogAtom);
  if (pockets.length === 0) {
    return null;
  }
  return (
    <div className="squarish:hidden relative shrink-0">
      {/* Over the numbers, and larger than they are while there's one. */}
      <button
        type="button"
        aria-label={SPIN_HISTORY}
        onClick={() => setHistoryOpen(true)}
        className="peer pointer-events-auto absolute top-0 left-0 size-full
          min-h-11 outline-none"
        style={{ minWidth: RECENT_NUMBERS_PX }}
      />
      <ol
        aria-label="Recent numbers"
        className="caps text-side-phone bg-surface peer-focus-visible:focus-ring
          overflow-hidden pl-[env(safe-area-inset-left)] -outline-offset-3!"
        style={{ maxHeight: FITTED_HEIGHT }}
      >
        {pockets.slice(0, MAX_COUNT).map((pocket, index) => (
          <li
            // Numbers repeat, so one is known by its place in the column.
            key={index}
            className={cn(index >= PHONE_COUNT && "max-bar:hidden")}
            style={{ height: RECENT_NUMBER_HEIGHT_PX }}
          >
            <PocketCell pocket={pocket} className="h-full w-9" />
          </li>
        ))}
      </ol>
    </div>
  );
}
