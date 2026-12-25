import { Suspense } from "react";
import { useAtom } from "jotai";

import { LoadFailed, orLoadFailed } from "@/components/LoadFailed";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import { useOpenerFocus } from "@/components/ui/useOpenerFocus";
import { accountDialogAtom } from "@/state/accountAtoms";

const TITLE = "Your account";

function AccountFailed() {
  return (
    <>
      <DialogTitle>{TITLE}</DialogTitle>
      <LoadFailed />
    </>
  );
}

const AccountScreens = orLoadFailed(
  () => import("@/account/AccountScreens"),
  AccountFailed,
);

/** Where a guest saves their account, and anyone signs in or out. */
export function AccountDialog() {
  const [isOpen, setOpen] = useAtom(accountDialogAtom);
  const openerFocus = useOpenerFocus(isOpen);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      <DialogContent
        // A stray tap would lose what's typed.
        onInteractOutside={(event) => event.preventDefault()}
        {...openerFocus}
      >
        <Suspense
          fallback={
            <>
              <DialogTitle>{TITLE}</DialogTitle>
              <DialogDescription role="status">Loading…</DialogDescription>
            </>
          }
        >
          <AccountScreens />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}
