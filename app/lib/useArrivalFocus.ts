import { useEffect } from "react";
import { atom, useSetAtom } from "jotai";

import { focusBar } from "@/lib/barFocus";

/** Whether you've gone somewhere whose bar hasn't come yet, to have the keyboard's focus. */
export const isFocusOwedAtom = atom(false);

const takeFocusAtom = atom(null, (get, set) => {
  if (!get(isFocusOwedAtom)) {
    return;
  }
  set(isFocusOwedAtom, false);
  // Something else can have it by now, such as a dialog or a key you've tabbed to.
  if (document.activeElement === document.body) {
    focusBar();
  }
});

/** Hands the bar the focus once it's there, or Tab would start from the top of the page. A table's bar comes well after its page. `place` tells one arrival from the next at a bar that stays. */
export function useArrivalFocus(hasBar = true, place = ""): void {
  const takeFocus = useSetAtom(takeFocusAtom);
  useEffect(() => {
    if (hasBar) {
      takeFocus();
    }
  }, [hasBar, place, takeFocus]);
}
