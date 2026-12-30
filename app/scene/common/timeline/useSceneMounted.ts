import { useLayoutEffect } from "react";

import type { InstantReason } from "@/scene/common/timeline/playback";

/** For the component that advances the timeline: it plays with motion while that's mounted, and lands everything at once when nothing would advance it. */
export function useSceneMounted(
  timeline: {
    setInstant(reason: InstantReason, on: boolean, now: number): void;
  } | null,
): void {
  // A layout effect, since React undoes those too when the scene suspends.
  useLayoutEffect(() => {
    timeline?.setInstant("noScene", false, performance.now());
    return () => timeline?.setInstant("noScene", true, performance.now());
  }, [timeline]);
}
