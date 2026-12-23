import { lazy, Suspense, useRef } from "react";
import { useAtom } from "jotai";

import { LoadFailed, orLoadFailed } from "@/components/LoadFailed";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/Dialog";
import { focusBar } from "@/scene/blackjack/barFocus";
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

const AccountScreens = lazy(
  orLoadFailed(() => import("@/account/AccountScreens"), AccountFailed),
);

/** Where a guest adds an email, and anyone signs in or out. */
export function AccountDialog() {
  const [isOpen, setOpen] = useAtom(accountDialogAtom);
  const openerRef = useRef<HTMLElement | null>(null);
  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {/* At the top of a phone's screen, clear of its keyboard. */}
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] max-w-sm overflow-y-auto
          max-sm:top-4 max-sm:translate-y-0"
        onOpenAutoFocus={() => {
          openerRef.current = document.querySelector<HTMLElement>(":focus");
        }}
        // A stray tap would lose the step, and another code is another email.
        onInteractOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const opener = openerRef.current;
          opener?.focus();
          if (opener === null || document.activeElement !== opener) {
            focusBar();
          }
        }}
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
