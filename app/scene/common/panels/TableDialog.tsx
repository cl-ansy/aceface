import { Suspense, useEffect, useRef } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import {
  LOBBY_MADE,
  TABLE_DIALOG_LABELS,
} from "@/scene/common/panels/tableText";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import {
  accountDialogAtom,
  accountLinkAtom,
  forgetWantedLobby,
  isHandFreeAtom,
  isSavedAtom,
  wantsLobby,
} from "@/state/accountAtoms";
import { newLobbyAtom, tableDialogAtom } from "@/state/tableAtoms";

const TableScreens = orLoadFailed(
  () => import("@/scene/common/panels/TableScreens"),
);

/** Where you find a lobby, host one or invite others to where you are. It opens New lobby by itself for a guest who went to save their account for it, once they have and no hand of theirs is in the way. */
export function TableDialog() {
  const [dialog, setDialog] = useAtom(tableDialogAtom);
  const isMade = useAtomValue(newLobbyAtom)?.kind === "made";
  const sheetRef = useRef<HTMLDivElement>(null);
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
  useEffect(() => {
    if (isMade) {
      // On a low window the form can be scrolled down, and the title is what says it's made.
      sheetRef.current?.scrollTo({ top: 0 });
    }
  }, [isMade]);

  function close() {
    if (dialog === "new") {
      forgetWantedLobby();
    }
    setDialog(null);
  }

  return (
    <Dialog open={dialog !== null} onOpenChange={close}>
      <DialogContent
        ref={sheetRef}
        aria-describedby={undefined}
        // On the sheet and not its first field, or a phone's keyboard would cover it.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          sheetRef.current?.focus();
        }}
        {...openerFocus}
      >
        <DialogTitle>
          {dialog === "new" && isMade
            ? LOBBY_MADE
            : dialog !== null && TABLE_DIALOG_LABELS[dialog]}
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
