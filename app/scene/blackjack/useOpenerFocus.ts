import { useRef } from "react";

import { focusBar } from "@/scene/blackjack/barFocus";

/** Gives focus back, as a dialog closes, to what had it as the dialog opened. Spread it on `DialogContent`. */
export function useOpenerFocus() {
  const openerRef = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      openerRef.current = document.querySelector<HTMLElement>(":focus");
    },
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
