import type { LobbyRefusal } from "@/connection/TableConnection";
import {
  FAILED_TEXT,
  NO_ANSWER_TEXT,
  SESSION_ENDED_TEXT,
} from "@/lib/failureText";
import type { NewLobbyFailure, ReadFailure } from "@/session/tableRequests";
import type { SwitchObstacle } from "@/state/switching";
import type { JoinFailure, Lobbies, TableDialog } from "@/state/tableAtoms";

import {
  GAME_NAMES,
  gameAt,
  parseLobbyTable,
  PERMANENT_TABLES,
} from "../../../../apiContract.ts";
import type { GameName } from "../../../../apiContract.ts";

export const LOBBY = "Lobby";
/** On the main key at a full table, since Lobby could be taken for Find a lobby. */
export const BACK_TO_LOBBY = "Back to lobby";
export const LOBBY_MADE = "Lobby made";
export const REFRESHING = "Refreshing…";
export const SWITCH_FAILED = "You couldn’t switch tables. Try again.";

export const TABLE_DIALOG_LABELS: Readonly<Record<TableDialog, string>> = {
  invite: "Invite",
  lobbies: "Find a lobby",
  new: "New lobby",
};

export const GAME_LABELS: Readonly<Record<GameName, string>> = {
  blackjack: "Blackjack",
  roulette: "Roulette",
};

export const NEW_LOBBY_FAILURE_TEXT: Readonly<Record<NewLobbyFailure, string>> =
  {
    nameNotAllowed:
      "That name isn’t allowed. Use plain letters, numbers and spaces, with only '\u00a0&\u00a0!\u00a0?\u00a0- as punctuation, and no swearing or the word Gambaly.",
    notSaved: "Create an account to host a lobby. You’ll keep your credits.",
    tooManyLobbies:
      "That’s all the new lobbies for now. Try again in 24 hours.",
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
  missing: "No lobby has that code. Check it and try again.",
  alreadyHere: "You’re already in this lobby.",
  full: "That lobby is full. Try again in a few minutes.",
  notNow: SWITCH_FAILED,
  noAnswer: NO_ANSWER_TEXT,
  sessionEnded: SESSION_ENDED_TEXT,
  failed: FAILED_TEXT,
};

/** Why another lobby won't have you, true of a row, a link and a code alike. */
export const LOBBY_REFUSAL_TEXT: Readonly<Record<LobbyRefusal, string>> = {
  lobbyFull: "That lobby is full.",
  lobbyGone: "That lobby isn’t open.",
};

/** Why a row didn't take you to its lobby. Nobody typed a code. */
export const ROW_FAILURE_TEXT: Readonly<Record<JoinFailure, string>> = {
  ...JOIN_FAILURE_TEXT,
  missing: LOBBY_REFUSAL_TEXT.lobbyGone,
};

export const LOBBY_FAILURE_TEXT: Readonly<Record<ReadFailure, string>> = {
  noAnswer: NO_ANSWER_TEXT,
  sessionEnded: SESSION_ENDED_TEXT,
  failed: FAILED_TEXT,
};

/** How the list is coming along. A failure is an alert of its own. */
export function lobbyStatusText(
  status: Lobbies["status"],
  lobbies: Lobbies["lobbies"],
): string | null {
  if (status === "loading") {
    return lobbies === null ? "Loading…" : REFRESHING;
  }
  if (status !== "loaded" || lobbies === null) {
    return null;
  }
  if (lobbies.length === 0) {
    return "No lobbies are open.";
  }
  return lobbies.length === 1 ? "1 lobby" : `${lobbies.length} lobbies`;
}

/** A game's name, or the server's own for one this page is too old to know. */
export function gameLabel(game: string): string {
  const known = GAME_NAMES.find((name) => name === game);
  return known === undefined ? game : GAME_LABELS[known];
}

/** A lobby's tables by game, such as `Blackjack, 2 roulette`. */
export function gamesText(games: ReadonlyArray<string>): string {
  const text = [...new Set(games)]
    .map((game) => {
      const count = games.filter((each) => each === game).length;
      const label = gameLabel(game).toLowerCase();
      return count === 1 ? label : `${count} ${label}`;
    })
    .join(", ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

export function peopleText(count: number): string {
  return count === 1 ? "1 person" : `${count} people`;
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
