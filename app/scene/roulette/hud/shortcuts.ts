import type { Shortcut } from "@/scene/common/hud/tableKeys";

/** The letter for each of the bar's keys. */
export const ROULETTE_KEYS = {
  undo: "U",
  clear: "C",
  repeat: "R",
  spin: "S",
  showShortcuts: "?",
} as const;

/** Every key at the table, with what it does. */
export const SHORTCUTS: ReadonlyArray<Shortcut> = [
  { key: ROULETTE_KEYS.undo, label: "Undo the last change" },
  { key: ROULETTE_KEYS.clear, label: "Clear your bets" },
  { key: ROULETTE_KEYS.repeat, label: "Repeat your last bets" },
  { key: ROULETTE_KEYS.spin, label: "Spin" },
  { key: "Arrows", label: "Move on the layout" },
  { key: "Enter", label: "Place a chip" },
  { key: ROULETTE_KEYS.showShortcuts, label: "Show these shortcuts" },
];
