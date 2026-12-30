import { useLayoutEffect } from "react";
import { atom, useSetAtom } from "jotai";

/** How many failures are on screen. The canvas can fail after a load has, and the first notice goes after the second comes. */
const failureCountAtom = atom(0);

/** Whether the page says that the table can't be drawn. */
export const hasSceneFailedAtom = atom((get) => get(failureCountAtom) > 0);

/** Goes in a notice that the table can't be drawn, for the page outside the canvas to know. */
export function SceneFailed() {
  const setCount = useSetAtom(failureCountAtom);
  useLayoutEffect(() => {
    setCount((count) => count + 1);
    return () => setCount((count) => count - 1);
  }, [setCount]);
  return null;
}
