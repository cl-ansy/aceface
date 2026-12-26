import { atomWithStorage, createJSONStorage } from "jotai/utils";

const OPEN_KEY = "aceface.devPanelOpen";

/** Whether the dev panel is open, kept for the tab's session since its link to the replay page reloads it. */
export const devPanelOpenAtom = atomWithStorage(
  OPEN_KEY,
  false,
  createJSONStorage<boolean>(() => window.sessionStorage),
);
