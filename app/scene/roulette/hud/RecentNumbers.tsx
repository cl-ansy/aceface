import { useAtomValue } from "jotai";

import { cn } from "@/lib/utils";
import { pocketColor } from "@/scene/roulette/pocketText";
import type { PocketColor } from "@/scene/roulette/pocketText";
import { recentPocketsAtom } from "@/state/rouletteAtoms";

/** What fits across the narrowest phone. The rest show from `bar`. */
const PHONE_COUNT = 8;
/** What stops short of the printed racetrack on a phone on its side. */
const SIDEWAYS_PHONE_COUNT = 7;

const CELL_COLORS: Readonly<Record<PocketColor, string>> = {
  red: "bg-chip-5",
  black: "bg-chip-100",
  green: "bg-chip-25",
};

/** Where the ball has landed, newest first, in the wheel's own colors. */
export function RecentNumbers() {
  const pockets = useAtomValue(recentPocketsAtom);
  if (pockets.length === 0) {
    return null;
  }
  return (
    <ol
      aria-label="Recent numbers"
      className="caps text-side-phone flex self-start
        pl-[env(safe-area-inset-left)]"
    >
      {pockets.map((pocket, index) => {
        const color = pocketColor(pocket);
        return (
          <li
            // Numbers repeat, so a cell is known by its place in the row.
            key={index}
            className={cn(
              "text-text flex h-9 min-w-9 items-center justify-center",
              CELL_COLORS[color],
              index >= PHONE_COUNT && "max-bar:hidden",
              index >= SIDEWAYS_PHONE_COUNT && "max-bar:landscape:hidden",
            )}
          >
            {pocket}
            <span className="sr-only"> {color}</span>
          </li>
        );
      })}
    </ol>
  );
}
