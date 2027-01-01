import { MARKER_KEY, MUTE_KEY } from "@/scene/common/hud/tableKeys";
import type { Shortcut } from "@/scene/common/hud/tableKeys";

/** The letter for each of the bar's keys, and for the sound. */
export const ROULETTE_KEYS = {
  undo: "U",
  clear: "C",
  repeat: "R",
  spin: "S",
  join: "J",
  leave: "L",
  switchView: "V",
  takeMarker: MARKER_KEY,
  mute: MUTE_KEY,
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
  { key: "Backspace", label: "Take a chip back" },
  { key: ROULETTE_KEYS.switchView, label: "Look at the wheel or the table" },
  { key: ROULETTE_KEYS.join, label: "Join the table" },
  { key: ROULETTE_KEYS.takeMarker, label: "Take marker" },
  { key: ROULETTE_KEYS.leave, label: "Leave your seat" },
  { key: ROULETTE_KEYS.mute, label: "Turn sound on or off" },
  { key: ROULETTE_KEYS.showShortcuts, label: "Show these shortcuts" },
];
