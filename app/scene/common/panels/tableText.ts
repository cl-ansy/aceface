import {
  FAILED_TEXT,
  NO_ANSWER_TEXT,
  SESSION_ENDED_TEXT,
} from "@/lib/failureText";
import type { ReadFailure, TableRequestFailure } from "@/session/tableRequests";
import type { SwitchObstacle } from "@/state/switching";
import type { JoinFailure, Lobby, TableDialog } from "@/state/tableAtoms";

import {
  gameAt,
  parseLobbyTable,
  PERMANENT_TABLES,
} from "../../../../apiContract.ts";
import type { GameName } from "../../../../apiContract.ts";

export const LOBBY = "Lobby";
export const NEW_TABLE = "New table";
export const REFRESHING = "Refreshing…";
export const SWITCH_FAILED = "You couldn’t switch tables. Try again.";

export const TABLE_DIALOG_LABELS: Readonly<Record<TableDialog, string>> = {
  invite: "Invite",
  playerTables: "Player tables",
  new: NEW_TABLE,
  join: "Join with a code",
};

export const GAME_LABELS: Readonly<Record<GameName, string>> = {
  blackjack: "Blackjack",
  roulette: "Roulette",
};

export const NEW_TABLE_FAILURE_TEXT: Readonly<
  Record<TableRequestFailure, string>
> = {
  nameNotAllowed:
    "That name isn’t allowed. Use plain letters, numbers and spaces, with only '\u00a0&\u00a0!\u00a0?\u00a0- as punctuation, and no swearing.",
  tooManyTables: "That’s all the new tables for now. Try again in 24 hours.",
  noAnswer: NO_ANSWER_TEXT,
  sessionEnded: SESSION_ENDED_TEXT,
  failed: FAILED_TEXT,
};

/** Why you can't go to another table. */
export const SWITCH_OBSTACLE_TEXT: Readonly<Record<SwitchObstacle, string>> = {
  handInTheWay: "Finish your round first.",
  ballRolling: "Wait for the ball to land.",
};

export const JOIN_FAILURE_TEXT: Readonly<Record<JoinFailure, string>> = {
  missing: "No table has that code. Check it and try again.",
  alreadyHere: "You’re already at this table.",
  ...SWITCH_OBSTACLE_TEXT,
  notNow: SWITCH_FAILED,
  noAnswer: NO_ANSWER_TEXT,
  sessionEnded: SESSION_ENDED_TEXT,
  failed: FAILED_TEXT,
};

export const LOBBY_FAILURE_TEXT: Readonly<Record<ReadFailure, string>> = {
  noAnswer: NO_ANSWER_TEXT,
  sessionEnded: SESSION_ENDED_TEXT,
  failed: FAILED_TEXT,
};

/** How the list is coming along. A failure is an alert of its own. */
export function lobbyStatusText(
  status: Lobby["status"],
  tables: Lobby["tables"],
): string | null {
  if (status === "loading") {
    return tables === null ? "Loading…" : REFRESHING;
  }
  if (status !== "loaded" || tables === null) {
    return null;
  }
  if (tables.length === 0) {
    return "No tables are open.";
  }
  return tables.length === 1 ? "1 table" : `${tables.length} tables`;
}

/** What a table goes by in a sentence, to someone in this lobby. */
function tablePhrase(table: string, lobby: string | null): string {
  const game = gameAt(table);
  if (PERMANENT_TABLES.includes(table)) {
    return `the old ${game} table`;
  }
  const lobbyTable = parseLobbyTable(table);
  if (lobbyTable === null) {
    return `table ${table}`;
  }
  const phrase =
    lobbyTable.number === 1
      ? `the ${game} table`
      : `${game} table ${lobbyTable.number}`;
  return lobbyTable.lobby === lobby ? phrase : `${phrase} in another lobby`;
}

/** Where your money is, when this isn't the table that has it. */
export function moneyElsewhereText(
  table: string,
  lobby: string | null,
): string {
  return `Your credits are at ${tablePhrase(table, lobby)}.`;
}

export function copyOutcomeText(isCopied: boolean): string {
  return isCopied
    ? "Link copied."
    : "Your browser didn’t copy it. Select the link and copy it yourself.";
}
