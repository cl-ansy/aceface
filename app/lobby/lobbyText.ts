import type { Phase as BlackjackPhase } from "@aceface/engine/blackjack";
import type { TableView as RouletteView } from "@aceface/engine/roulette";

import { gameLabel } from "@/scene/common/panels/tableText";
import type { LobbyNotice } from "@/state/lobby";

import { parseLobbyTable } from "../../apiContract.ts";
import type { LobbyTableView } from "../../apiContract.ts";

const PHASE_TEXT: Readonly<
  Record<BlackjackPhase | RouletteView["phase"], string>
> = {
  waiting: "Waiting for bets",
  betting: "Taking bets",
  dealing: "Dealing",
  insurance: "Offering insurance",
  playing: "Playing",
  dealerPlay: "Dealer’s turn",
};
const PHASES: ReadonlyMap<string, string> = new Map(Object.entries(PHASE_TEXT));

/** What a table is doing, or null when the lobby doesn't say or this page is too old to know. */
export function phaseText(phase: string | null): string | null {
  return phase === null ? null : (PHASES.get(phase) ?? null);
}

/** The table's game, with its number from a game's second table on. */
export function tableTitle({
  name,
  game,
}: Pick<LobbyTableView, "name" | "game">): string {
  const label = gameLabel(game);
  const number = parseLobbyTable(name)?.number ?? 1;
  return number === 1 ? label : `${label} ${number}`;
}

export function isFull({
  seats,
  taken,
}: Pick<LobbyTableView, "seats" | "taken">): boolean {
  return taken.length >= seats;
}

type TableAction = "Join" | "Watch" | "Go back";

/** What a table's key does, or null when it takes nobody new. */
export function tableAction(
  table: LobbyTableView,
  isYours: boolean,
): TableAction | null {
  if (isYours) {
    return "Go back";
  }
  if (table.isClosing) {
    return null;
  }
  return isFull(table) ? "Watch" : "Join";
}

/** A table's key to a screen reader, which hears it without the table's name beside it. */
export function tableActionLabel(action: TableAction, title: string): string {
  return action === "Go back" ? `${action} to ${title}` : `${action} ${title}`;
}

export const CLOSING = "Closing";

/** In place of the way back to a table that only opens from its lobby. */
export const BACK_ONCE_IN_LOBBY = "You can go back once you’re in the lobby.";

export const LOBBY_NOTICE_TEXT: Readonly<Record<LobbyNotice, string>> = {
  lobbyFull: "That lobby is full. You’re still in this one.",
  lobbyGone:
    "There’s no lobby with that code, or it has closed. You’re still in this one.",
  noTable: "That table isn’t open. Pick another one.",
};

/** In place of what a table says, since the lobby can be open in a few tabs. */
export const LOBBY_OPENED_ELSEWHERE = {
  title: "The lobby is open in other tabs",
  reason: "You have it open in too many to use it here.",
} as const;
