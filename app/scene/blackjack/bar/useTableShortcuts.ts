import { useEffect } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import type { LegalAction } from "@aceface/engine/blackjack";

import { keyAction, TABLE_KEYS } from "@/scene/blackjack/bar/shortcuts";
import { isOverlayOpen, isTextEntry } from "@/scene/common/hud/tableKeys";
import {
  canTakeMarkerAtom,
  legalActionsAtom,
  sendIntentAtom,
  takeMarkerAtom,
} from "@/state/blackjackAtoms";
import { isTableShownAtom } from "@/state/lobbyScene";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import { isSoundMutedAtom } from "@/state/soundSettings";

const NO_ACTIONS: ReadonlyArray<LegalAction> = [];

/**
 * A key for each of your seat's actions, sent as its button would send it, and
 * one for the sound.
 * `betCents` is what B places, null while there's no bet to place. Nothing is
 * played on a table that isn't drawn yet.
 */
export function useTableShortcuts(betCents: number | null) {
  const actions = useAtomValue(legalActionsAtom) ?? NO_ACTIONS;
  const sendIntent = useSetAtom(sendIntentAtom);
  const canTakeMarker = useAtomValue(canTakeMarkerAtom);
  const takeMarker = useSetAtom(takeMarkerAtom);
  const isTableShown = useAtomValue(isTableShownAtom);
  const setRulesTab = useSetAtom(rulesDialogAtom);
  const setMuted = useSetAtom(isSoundMutedAtom);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      // A keydown goes to the focused element, so this is its target.
      const target = document.activeElement;
      if (isTextEntry(target) || isOverlayOpen()) {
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
      } else if (action.kind === "toggleMute") {
        setMuted((wasMuted) => !wasMuted);
      } else if (isTableShown || action.action.type === "leave") {
        sendIntent(action.action);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    actions,
    betCents,
    canTakeMarker,
    isTableShown,
    sendIntent,
    setMuted,
    setRulesTab,
    takeMarker,
  ]);
}
