import { Suspense, useEffect, useRef } from "react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";

import { orLoadFailed } from "@/components/LoadFailed";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { RefreshLobbies } from "@/scene/common/panels/RefreshLobbies";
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

/** Where you find other lobbies, host one or invite others to where you are. It opens Host a lobby by itself for a guest who went to save their account for it, once they have and no hand of theirs is in the way. */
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
    // On a low window the last screen can be scrolled down, and the title is what says that it's another one.
    sheetRef.current?.scrollTo({ top: 0 });
  }, [dialog, isMade]);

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
        <div className="flex shrink-0 items-center pr-12">
          <DialogTitle className="pr-0">
            {dialog === "new" && isMade
              ? LOBBY_MADE
              : dialog !== null && TABLE_DIALOG_LABELS[dialog]}
          </DialogTitle>
          {dialog === "lobbies" && <RefreshLobbies />}
        </div>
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
