import { atom } from "jotai";

/** Whether the page is on screen. A screen reader says nothing about what changes while it isn't. */
export const pageVisibleAtom = atom(true);

pageVisibleAtom.onMount = (setVisible) => {
  const follow = () => setVisible(document.visibilityState === "visible");
  follow();
  document.addEventListener("visibilitychange", follow);
  return () => document.removeEventListener("visibilitychange", follow);
};
