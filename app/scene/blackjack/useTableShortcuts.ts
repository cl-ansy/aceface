import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import type { PlayerAction, LegalAction } from "@aceface/engine/blackjack";

import {
  BET_KEY,
  isTextEntry,
  MARKER_KEY,
  shortcutAction,
  SHORTCUTS_KEY,
} from "@/scene/blackjack/shortcuts";
import {
  canTakeMarkerAtom,
  legalActionsAtom,
  sendIntentAtom,
  takeMarkerAtom,
} from "@/state/blackjackAtoms";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";

const NO_ACTIONS: ReadonlyArray<LegalAction> = [];
const OPEN_DIALOG = '[role="dialog"], [role="alertdialog"]';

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
      if (isTextEntry(target) || document.querySelector(OPEN_DIALOG)) {
        return;
      }
      if (event.key === SHORTCUTS_KEY) {
        event.preventDefault();
        setRulesTab("shortcuts");
        return;
      }
      const key = event.key.toUpperCase();
      if (key === MARKER_KEY) {
        if (canTakeMarker) {
          event.preventDefault();
          takeMarker();
        }
        return;
      }
      const bet: PlayerAction | null =
        betCents === null ? null : { type: "bet", amountCents: betCents };
      const action = key === BET_KEY ? bet : shortcutAction(key, actions);
      if (action !== null) {
        event.preventDefault();
        sendIntent(action);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [actions, betCents, canTakeMarker, sendIntent, setRulesTab, takeMarker]);
}
