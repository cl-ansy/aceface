import { atom } from "jotai";

export type RulesTab = "rules" | "shortcuts";

/** The rules dialog's open tab, or null while it's closed. */
export const rulesDialogAtom = atom<RulesTab | null>(null);
