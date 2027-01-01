import type { Store } from "jotai";

import type { SoundPlayer } from "@/audio/soundPlayer";
import { pageVisibleAtom } from "@/state/pageVisibility";
import { effectsGainAtom } from "@/state/soundSettings";

/** A touch counts as a gesture only as it ends, and a mouse as it starts. */
const GESTURES = ["pointerdown", "pointerup", "keydown"] as const;

/**
 * Lets the player make sound once there's been a gesture, for as long as the
 * page is on screen, as loud as the settings say. Returns what undoes it.
 */
export function bindSound(
  store: Store,
  win: EventTarget,
  player: Pick<SoundPlayer<never>, "resume" | "suspend" | "setEffectsGain">,
): () => void {
  let hasHadGesture = false;

  // It listens for the life of the page, since iOS can interrupt the sound later and only a gesture brings it back.
  function onGesture(): void {
    if (store.get(pageVisibleAtom)) {
      hasHadGesture = true;
      player.resume();
    }
  }

  function followVisibility(): void {
    if (!store.get(pageVisibleAtom)) {
      player.suspend();
    } else if (hasHadGesture) {
      player.resume();
    }
  }

  function followGain(): void {
    player.setEffectsGain(store.get(effectsGainAtom));
  }

  const stopVisibility = store.sub(pageVisibleAtom, followVisibility);
  const stopGain = store.sub(effectsGainAtom, followGain);
  followGain();
  for (const gesture of GESTURES) {
    win.addEventListener(gesture, onGesture, { capture: true });
  }

  return () => {
    stopVisibility();
    stopGain();
    for (const gesture of GESTURES) {
      win.removeEventListener(gesture, onGesture, { capture: true });
    }
  };
}
