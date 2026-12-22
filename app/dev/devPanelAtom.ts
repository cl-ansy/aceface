import { atomWithStorage, createJSONStorage } from "jotai/utils";

const OPEN_KEY = "aceface.devPanelOpen";

/** Whether the dev panel is open, kept for the tab's session since its replay link reloads the page. */
export const devPanelOpenAtom = atomWithStorage(
  OPEN_KEY,
  false,
  createJSONStorage<boolean>(() => window.sessionStorage),
);
