import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import type { LegalAction } from "@aceface/engine/blackjack";

import {
  isTextEntry,
  keyAction,
  TABLE_KEYS,
} from "@/scene/blackjack/bar/shortcuts";
import {
  canTakeMarkerAtom,
  legalActionsAtom,
  sendIntentAtom,
  takeMarkerAtom,
} from "@/state/blackjackAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";

const NO_ACTIONS: ReadonlyArray<LegalAction> = [];
const OPEN_OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/**
 * A key for each of your seat's actions, sent as its button would send it.
 * `betCents` is what B places, null while there's no bet to place.
 */
export function useTableShortcuts(betCents: number | null) {
  const actions = useAtomValue(legalActionsAtom) ?? NO_ACTIONS;
  const sendIntent = useSetAtom(sendIntentAtom);
  const canTakeMarker = useAtomValue(canTakeMarkerAtom);
  const takeMarker = useSetAtom(takeMarkerAtom);
  const setRulesTab = useSetAtom(rulesDialogAtom);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      // A keydown goes to the focused element, so this is its target.
      const target = document.activeElement;
      if (isTextEntry(target) || document.querySelector(OPEN_OVERLAY)) {
        return;
      }
      if (event.key === TABLE_KEYS.showShortcuts) {
        event.preventDefault();
        setRulesTab("shortcuts");
        return;
      }
      const action = keyAction(event.key.toUpperCase(), {
        actions,
        betCents,
        canTakeMarker,
      });
      if (action === null) {
        return;
      }
      event.preventDefault();
      if (action.kind === "takeMarker") {
        takeMarker();
      } else {
        sendIntent(action.action);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [actions, betCents, canTakeMarker, sendIntent, setRulesTab, takeMarker]);
}
