import { Suspense, useEffect } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { TABLE_DIALOG_LABELS } from "@/scene/common/panels/tableText";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import {
  accountDialogAtom,
  accountLinkAtom,
  forgetWantedLobby,
  isHandFreeAtom,
  isSavedAtom,
  wantsLobby,
} from "@/state/accountAtoms";
import { tableDialogAtom } from "@/state/tableAtoms";

const TableScreens = orLoadFailed(
  () => import("@/scene/common/panels/TableScreens"),
);

/** Where you find a lobby, host one or invite others to where you are. It opens New lobby by itself for a guest who went to save their account for it, once they have and no hand of theirs is in the way. */
export function TableDialog() {
  const [dialog, setDialog] = useAtom(tableDialogAtom);
  const openerFocus = useOpenerFocus(dialog !== null);
  const setAccountDialogOpen = useSetAtom(accountDialogAtom);
  const isSaved = useAtomValue(isSavedAtom);
  const hasLink = useAtomValue(accountLinkAtom) !== null;
  const isHandFree = useAtomValue(isHandFreeAtom);
  useEffect(() => {
    if (isSaved && !hasLink && isHandFree && wantsLobby()) {
      setAccountDialogOpen(false);
      setDialog("new");
    }
  }, [isSaved, hasLink, isHandFree, setAccountDialogOpen, setDialog]);

  function close() {
    if (dialog === "new") {
      forgetWantedLobby();
    }
    setDialog(null);
  }

  return (
    <Dialog open={dialog !== null} onOpenChange={close}>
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
