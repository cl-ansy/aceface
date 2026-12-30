import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { cn } from "@/lib/utils";
import { FactList } from "@/scene/common/panels/FactList";
import type { DialogRow } from "@/scene/common/panels/TableMenu";
import { PocketCell } from "@/scene/roulette/hud/PocketCell";
import { spinSummary } from "@/scene/roulette/panels/spinSummary";
import { pocketColor } from "@/scene/roulette/pocketText";
import type { PocketColor } from "@/scene/roulette/pocketText";
import { pastPocketsAtom } from "@/state/rouletteAtoms";
import { spinHistoryDialogAtom } from "@/state/spinHistoryDialogAtom";

export const SPIN_HISTORY = "Spin history";

/** Red at the left and black at the right, with the zeros between them. */
const LANES: Readonly<Record<PocketColor, string>> = {
  red: "col-start-1",
  green: "col-start-2",
  black: "col-start-3",
};

/**
 * Ten rows and a half, so the cut through the next one says there are more. An
 * upright phone too short for that drops whole rows, by the 85dvh a sheet can
 * be less the 19.75rem of it that isn't the board.
 */
const BOARD_HEIGHT = `max-h-94.5
  max-bar:portrait:max-h-[min(23.625rem,round(down,85dvh_-_19.875rem_-_max(1rem,env(safe-area-inset-bottom)),2.25rem)_+_1.125rem)]`;

/** A spin to a row, newest at the top, with how often each came up beside them, or under them on an upright phone. */
function PastSpins() {
  const pockets = useAtomValue(pastPocketsAtom);
  return (
    <div
      className="bar:flex-row bar:gap-x-12 flex min-h-0 flex-col gap-x-6 gap-y-5
        landscape:flex-row"
    >
      <ol
        aria-label="Past numbers, newest first"
        // It scrolls, and it's a Tab stop so the arrows can scroll it. Relative,
        // or the colors in words are laid out in the sheet and make that scroll too.
        tabIndex={0}
        className={cn(
          `caps text-side-phone focus-visible:focus-ring bar:basis-90 relative
          min-h-0 w-full max-w-90 [scrollbar-width:thin] overflow-y-auto
          outline-none landscape:basis-90`,
          BOARD_HEIGHT,
        )}
      >
        {pockets.map((pocket, index) => (
          <li
            // Numbers repeat, so a spin is known by its place in the list.
            key={index}
            className="border-line grid h-9 grid-cols-[2fr_1fr_2fr] border-b"
          >
            <PocketCell
              pocket={pocket}
              className={LANES[pocketColor(pocket)]}
            />
          </li>
        ))}
      </ol>
      <div className="bar:grow shrink-0 landscape:min-w-64 landscape:grow">
        <FactList groups={[spinSummary(pockets)]} className="bar:columns-1" />
        <p className="mt-5">Past spins don’t change the next one.</p>
      </div>
    </div>
  );
}

/** The history's row in the table's menu, once there's been a spin, on a squarish window. The rest have the recent numbers to open it. */
export function useSpinHistoryRow(): ReadonlyArray<DialogRow> {
  const isEmpty = useAtomValue(pastPocketsAtom).length === 0;
  const setOpen = useSetAtom(spinHistoryDialogAtom);
  return isEmpty
    ? []
    : [
        {
          label: SPIN_HISTORY,
          className: "hidden squarish:flex",
          open: () => setOpen(true),
        },
      ];
}

/** The table's past numbers, opened from its menu or the recent ones. */
export function SpinHistoryDialog() {
  const [isOpen, setOpen] = useAtom(spinHistoryDialogAtom);
  const isEmpty = useAtomValue(pastPocketsAtom).length === 0;
  const openerFocus = useOpenerFocus(isOpen);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent aria-describedby={undefined} {...openerFocus}>
        <DialogTitle>{SPIN_HISTORY}</DialogTitle>
        {isEmpty ? <p>No spins yet.</p> : <PastSpins />}
      </DialogContent>
    </Dialog>
  );
}
