import { lazy, Suspense, useRef } from "react";
import { useAtom } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { focusBar } from "@/scene/blackjack/barFocus";
import { TABLE_ITEM_LABELS } from "@/scene/blackjack/tableText";
import { tableDialogAtom } from "@/state/tableAtoms";

const TableScreens = lazy(
  orLoadFailed(() => import("@/scene/blackjack/TableScreens")),
);

/** Where you find a table, make one, join one by its code or invite others to yours. */
export function TableDialog() {
  const [dialog, setDialog] = useAtom(tableDialogAtom);
  const openerRef = useRef<HTMLElement | null>(null);
  return (
    <Dialog open={dialog !== null} onOpenChange={() => setDialog(null)}>
      <DialogContent
        aria-describedby={undefined}
        onOpenAutoFocus={() => {
          openerRef.current = document.querySelector<HTMLElement>(":focus");
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // The bar's own keys can be gone by now.
          const opener = openerRef.current;
          opener?.focus();
          if (opener === null || document.activeElement !== opener) {
            focusBar();
          }
        }}
      >
        <DialogTitle>
          {dialog !== null && TABLE_ITEM_LABELS[dialog]}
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
