import { atom } from "jotai";

import { PHONE_QUERY } from "@/lib/viewport";

/** Whether the screen is under `bar` wide, where the bottom bar's chips swipe and its notices hold every key. */
export const phoneViewportAtom = atom(false);

phoneViewportAtom.onMount = (setPhone) => {
  const query = window.matchMedia(PHONE_QUERY);
  const follow = () => setPhone(query.matches);
  follow();
  query.addEventListener("change", follow);
  return () => query.removeEventListener("change", follow);
};
