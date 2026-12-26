import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { FactList } from "@/scene/common/panels/FactList";
import type { DialogRow } from "@/scene/common/panels/TableMenu";
import { PocketCell } from "@/scene/roulette/hud/PocketCell";
import { spinSummary } from "@/scene/roulette/panels/spinSummary";
import { pastPocketsAtom } from "@/state/rouletteAtoms";
import { spinHistoryDialogAtom } from "@/state/spinHistoryDialogAtom";

export const SPIN_HISTORY = "Spin history";

/** The numbers, with how often they came up beside them, or under them on an upright phone. */
function PastSpins() {
  const pockets = useAtomValue(pastPocketsAtom);
  return (
    <section
      aria-label={SPIN_HISTORY}
      // It scrolls, and it's a Tab stop so the arrows can scroll it.
      tabIndex={0}
      className="focus-visible:focus-ring -mx-4 flex min-h-0 flex-wrap gap-x-12
        gap-y-5 overflow-y-auto px-4 pt-1 -outline-offset-3! outline-none"
    >
      <ol
        aria-label="Past numbers, newest first"
        className="caps text-side-phone grid w-full max-w-90 grid-cols-10
          content-start"
      >
        {pockets.map((pocket, index) => (
          // Numbers repeat, so a cell is known by its place in the list.
          <PocketCell key={index} pocket={pocket} className="min-w-0" />
        ))}
      </ol>
      <div className="grow basis-64">
        <FactList groups={[spinSummary(pockets)]} className="bar:columns-1" />
        <p className="mt-5">Past spins don’t change the next one.</p>
      </div>
    </section>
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
