import { atom } from "jotai";

export const RULES_TABS = ["rules", "shortcuts", "stats", "about"] as const;

export type RulesTab = (typeof RULES_TABS)[number];

/** The rules dialog's open tab, or null while it's closed. */
export const rulesDialogAtom = atom<RulesTab | null>(null);
