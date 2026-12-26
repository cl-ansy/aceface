import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import type { InstantReason } from "@/scene/common/timeline/playback";

type Listenable = {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
};

/** The parts of a window this reads, so tests can pass a stub. */
export type MotionWindow = {
  readonly document: Listenable & {
    readonly visibilityState: DocumentVisibilityState;
  };
  matchMedia(query: string): Listenable & { readonly matches: boolean };
};

/** Plays the table instantly while the tab is hidden or the player prefers reduced motion. */
export function bindMotionPreferences(
  timeline: {
    setInstant(reason: InstantReason, on: boolean, now: number): void;
  },
  win: MotionWindow,
): () => void {
  const reducedMotion = win.matchMedia(REDUCED_MOTION_QUERY);
  const followVisibility = () =>
    timeline.setInstant(
      "hidden",
      win.document.visibilityState === "hidden",
      performance.now(),
    );
  const followReducedMotion = () =>
    timeline.setInstant(
      "reducedMotion",
      reducedMotion.matches,
      performance.now(),
    );

  followVisibility();
  followReducedMotion();
  win.document.addEventListener("visibilitychange", followVisibility);
  reducedMotion.addEventListener("change", followReducedMotion);
  return () => {
    win.document.removeEventListener("visibilitychange", followVisibility);
    reducedMotion.removeEventListener("change", followReducedMotion);
  };
}
