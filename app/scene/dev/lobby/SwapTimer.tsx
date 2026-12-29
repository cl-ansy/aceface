import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useAtomValue, useSetAtom } from "jotai";

import {
  isFullShownAtom,
  lowKindAtom,
  swapsAtom,
} from "@/scene/dev/lobby/lobbyAtoms";

/** What a table still uploads once it shows can hold up the frames behind it. */
const AFTER_SHOWN_MS = 500;

function longestGap(times: ReadonlyArray<number>): number {
  return times.reduce(
    (longest, time, index) =>
      Math.max(longest, time - (times[index - 1] ?? time)),
    0,
  );
}

/** Times one trip to a table. It draws every frame until the swap is over, since a gap between frames nobody asked for isn't a slow one. */
export function SwapTimer({ table }: { readonly table: string }) {
  const isShown = useAtomValue(isFullShownAtom);
  const kind = useAtomValue(lowKindAtom);
  const setSwaps = useSetAtom(swapsAtom);
  const times = useRef<Array<number>>([]);
  /** How many frames were drawn before the full table's first. */
  const framesBefore = useRef<number | null>(null);
  const isDone = useRef(false);

  useFrame(({ invalidate }) => {
    if (isDone.current) {
      return;
    }
    const now = performance.now();
    times.current.push(now);
    const [startedAt = now] = times.current;
    if (framesBefore.current === null && isShown) {
      framesBefore.current = times.current.length;
    }
    const shownAt = times.current[(framesBefore.current ?? 0) - 1];
    if (
      framesBefore.current === null ||
      shownAt === undefined ||
      now < shownAt + AFTER_SHOWN_MS
    ) {
      invalidate();
      return;
    }
    isDone.current = true;
    const before = times.current.slice(0, framesBefore.current);
    const after = times.current.slice(framesBefore.current - 1);
    setSwaps((swaps) => [
      ...swaps,
      {
        table,
        kind,
        toShownMs: shownAt - startedAt,
        longestBeforeMs: longestGap(before),
        longestAfterMs: longestGap(after),
      },
    ]);
  });

  return null;
}
