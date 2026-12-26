import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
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
        className="caps text-side-phone focus-visible:focus-ring bar:basis-90
          relative max-h-90 min-h-0 w-full max-w-90 [scrollbar-width:thin]
          overflow-y-auto outline-none landscape:basis-90"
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

/** The history's row in the table's menu, once there's been a spin. */
export function useSpinHistoryRow(): ReadonlyArray<DialogRow> {
  const isEmpty = useAtomValue(pastPocketsAtom).length === 0;
  const setOpen = useSetAtom(spinHistoryDialogAtom);
  return isEmpty ? [] : [{ label: SPIN_HISTORY, open: () => setOpen(true) }];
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
