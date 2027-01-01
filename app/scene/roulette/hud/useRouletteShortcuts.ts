import { useEffect } from "react";
import { useStore } from "jotai";
import type { Store } from "jotai";

import { isOverlayOpen, isTextEntry } from "@/scene/common/hud/tableKeys";
import { ROULETTE_KEYS } from "@/scene/roulette/hud/shortcuts";
import { takeMarkerAtom } from "@/state/debt";
import { switchViewAtom } from "@/state/rouletteAtoms";
import {
  clearBetsAtom,
  leaveAtom,
  repeatBetsAtom,
  spinAtom,
  undoBetAtom,
} from "@/state/rouletteBets";
import { joinAtom } from "@/state/rouletteSeats";
import { rulesDialogAtom } from "@/state/rulesDialogAtom";
import { isSoundMutedAtom } from "@/state/soundSettings";

/** What each key does. Like its button, it does nothing while it can't. */
const KEY_ACTIONS: ReadonlyMap<string, (store: Store) => void> = new Map([
  [ROULETTE_KEYS.undo, (store) => store.set(undoBetAtom)],
  [ROULETTE_KEYS.clear, (store) => store.set(clearBetsAtom)],
  [ROULETTE_KEYS.repeat, (store) => store.set(repeatBetsAtom)],
  [ROULETTE_KEYS.spin, (store) => store.set(spinAtom)],
  [ROULETTE_KEYS.join, (store) => store.set(joinAtom)],
  [ROULETTE_KEYS.leave, (store) => store.set(leaveAtom)],
  [ROULETTE_KEYS.switchView, (store) => store.set(switchViewAtom)],
  [ROULETTE_KEYS.takeMarker, (store) => store.set(takeMarkerAtom)],
  [
    ROULETTE_KEYS.mute,
    (store) => store.set(isSoundMutedAtom, (wasMuted) => !wasMuted),
  ],
  [
    ROULETTE_KEYS.showShortcuts,
    (store) => store.set(rulesDialogAtom, "shortcuts"),
  ],
]);

/** A letter for each of the bar's keys, and for the sound. */
export function useRouletteShortcuts(): void {
  const store = useStore();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      const act = KEY_ACTIONS.get(event.key.toUpperCase());
      if (
        act === undefined ||
        isTextEntry(document.activeElement) ||
        isOverlayOpen()
      ) {
        return;
      }
      event.preventDefault();
      act(store);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [store]);
}
