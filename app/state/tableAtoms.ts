import { atom } from "jotai";

import { findTable, requestNewTable } from "@/session/tableRequests";
import type { NewTableAnswer } from "@/session/tableRequests";
import {
  currentTableAtom,
  isHandInTheWayAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/blackjackAtoms";

export type TableDialog = "new" | "join" | "invite";

/** The table you've made from this page. It stays, so opening the dialog again shows its code and makes no other. */
export const newTableAtom = atom<NewTableAnswer | { kind: "making" } | null>(
  null,
);

/** Makes a table, unless this page has one or is waiting for one. */
export const makeTableAtom = atom(null, async (get, set) => {
  const kind = get(newTableAtom)?.kind;
  if (kind === "making" || kind === "made") {
    return;
  }
  set(newTableAtom, { kind: "making" });
  set(newTableAtom, await requestNewTable());
});

const shownDialogAtom = atom<TableDialog | null>(null);

/** The open dialog about tables, or null. Opening one takes down an old failure, and New table makes the table. */
export const tableDialogAtom = atom(
  (get) => get(shownDialogAtom),
  (get, set, dialog: TableDialog | null) => {
    if (get(tableSwitchAtom)?.status === "failed") {
      set(tableSwitchAtom, null);
    }
    set(shownDialogAtom, dialog);
    if (dialog === "new") {
      void set(makeTableAtom);
    }
  },
);

/** Why a code didn't take you to its table. */
export type JoinFailure =
  "missing" | "alreadyHere" | "handInTheWay" | "notNow" | "noAnswer" | "failed";

/** Goes to the table with this code, or says why not. */
export const joinTableAtom = atom(
  null,
  async (get, set, code: string): Promise<JoinFailure | null> => {
    const lookup = await findTable(code);
    if (lookup.kind === "missing") {
      return "missing";
    }
    if (lookup.kind === "failed") {
      return lookup.reason;
    }
    if (lookup.code === get(currentTableAtom)) {
      return "alreadyHere";
    }
    if (set(switchTableAtom, lookup.code)) {
      return null;
    }
    return get(isHandInTheWayAtom) ? "handInTheWay" : "notNow";
  },
);
