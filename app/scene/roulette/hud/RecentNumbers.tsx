import { useAtomValue, useSetAtom } from "jotai";

import { cn } from "@/lib/utils";
import { PocketCell } from "@/scene/roulette/hud/PocketCell";
import { SPIN_HISTORY } from "@/scene/roulette/panels/SpinHistory";
import { pastPocketsAtom } from "@/state/rouletteAtoms";
import { spinHistoryDialogAtom } from "@/state/spinHistoryDialogAtom";

const MAX_COUNT = 10;
/** What fits across the narrowest phone. The rest show from `bar`. */
const PHONE_COUNT = 8;
/** What stops short of the printed racetrack on a phone on its side, whatever its width. The layout's view changes at the same height, in `views.ts`. */
const SHORT_SCREEN_COUNT = 5;

/** Where the ball has landed, newest first. Pressing it opens the rest. */
export function RecentNumbers() {
  const pockets = useAtomValue(pastPocketsAtom);
  const setHistoryOpen = useSetAtom(spinHistoryDialogAtom);
  if (pockets.length === 0) {
    return null;
  }
  return (
    // Under the corner, which the top of the tap area can reach on a phone.
    <div className="relative -z-1 min-w-0">
      <ol
        aria-label="Recent numbers"
        // What Reconnecting leaves no room for wraps, and is cut off whole.
        className="caps text-side-phone flex h-9 flex-wrap overflow-hidden
          pl-[env(safe-area-inset-left)]"
      >
        {pockets.slice(0, MAX_COUNT).map((pocket, index) => (
          <PocketCell
            // Numbers repeat, so a cell is known by its place in the row.
            key={index}
            pocket={pocket}
            className={cn(
              index >= PHONE_COUNT && "max-bar:hidden",
              index >= SHORT_SCREEN_COUNT && "[@media(height<480px)]:hidden",
            )}
          />
        ))}
      </ol>
      <button
        type="button"
        aria-label={SPIN_HISTORY}
        onClick={() => setHistoryOpen(true)}
        // Its tap area grows up to 44px and never down, where the printed layout starts.
        className="focus-visible:focus-ring pointer-events-auto absolute inset-0
          -outline-offset-3! outline-none before:absolute before:inset-x-0
          before:-top-2 before:bottom-0 before:min-w-11"
      />
    </div>
  );
}
