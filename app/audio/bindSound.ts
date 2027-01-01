import type { Store } from "jotai";

import type { SoundPlayer } from "@/audio/soundPlayer";
import { pageVisibleAtom } from "@/state/pageVisibility";
import { effectsGainAtom } from "@/state/soundSettings";

const GESTURES = ["pointerdown", "pointerup", "keydown"] as const;

/** Only a mouse's press counts as a gesture as it starts. A finger's or a pen's counts as it ends, and a context made before that logs a warning. */
function isTouchStart(event: Event): boolean {
  return (
    event.type === "pointerdown" &&
    "pointerType" in event &&
    event.pointerType !== "mouse"
  );
}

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
  function onGesture(event: Event): void {
    if (isTouchStart(event)) {
      return;
    }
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
