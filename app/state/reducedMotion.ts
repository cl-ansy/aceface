import { atom } from "jotai";

import { REDUCED_MOTION_QUERY } from "@/lib/motion";

/** Whether the player asked for less motion. */
export const reducedMotionAtom = atom(false);

reducedMotionAtom.onMount = (setReduced) => {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  const follow = () => setReduced(query.matches);
  follow();
  query.addEventListener("change", follow);
  return () => query.removeEventListener("change", follow);
};
