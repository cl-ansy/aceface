import { Suspense } from "react";
import { useAtom } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { TABLE_DIALOG_LABELS } from "@/scene/common/panels/tableText";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { tableDialogAtom } from "@/state/tableAtoms";

const TableScreens = orLoadFailed(
  () => import("@/scene/common/panels/TableScreens"),
);

/** Where you find a table, make one, join one by its code or invite others to yours. */
export function TableDialog() {
  const [dialog, setDialog] = useAtom(tableDialogAtom);
  const openerFocus = useOpenerFocus(dialog !== null);
  return (
    <Dialog open={dialog !== null} onOpenChange={() => setDialog(null)}>
      <DialogContent aria-describedby={undefined} {...openerFocus}>
        <DialogTitle>
          {dialog !== null && TABLE_DIALOG_LABELS[dialog]}
        </DialogTitle>
        <Suspense
          fallback={
            <p role="status" className="text-text-muted">
              Loading…
            </p>
          }
        >
          {dialog !== null && <TableScreens dialog={dialog} />}
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}
