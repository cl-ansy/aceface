import { useLayoutEffect, useRef } from "react";

import { focusBar } from "@/lib/barFocus";

/** Gives focus back, as a dialog closes, to what had it as the dialog opened. Spread it on `DialogContent`. */
export function useOpenerFocus(isOpen: boolean) {
  const openerRef = useRef<HTMLElement | null>(null);
  // Not in onOpenAutoFocus, which Radix skips when a field's autoFocus has already moved the focus into the dialog. This runs before the dialog's portal mounts its fields.
  useLayoutEffect(() => {
    if (isOpen) {
      openerRef.current = document.querySelector<HTMLElement>(":focus");
    }
  }, [isOpen]);
  return {
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      const opener = openerRef.current;
      opener?.focus();
      // It can be gone by now, such as a key or a chip whose bet has landed.
      if (opener === null || document.activeElement !== opener) {
        focusBar();
      }
    },
  };
}
