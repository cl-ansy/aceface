import { MAIN_TABLE, ROULETTE_TABLE } from "@/connection/tablePath";
import {
  FAILED_TEXT,
  NO_ANSWER_TEXT,
  SESSION_ENDED_TEXT,
} from "@/lib/failureText";
import type {
  LobbyTable,
  ReadFailure,
  TableRequestFailure,
} from "@/session/tableRequests";
import type { SwitchObstacle } from "@/state/switching";
import type { JoinFailure, Lobby, TableDialog } from "@/state/tableAtoms";

import type { GameName } from "../../../../apiContract.ts";

export const LOBBY = "Lobby";
export const NEW_TABLE = "New table";
export const REFRESHING = "Refreshing…";
export const SWITCH_FAILED = "You couldn’t switch tables. Try again.";

/** The tables that are always there, in the menu's order. */
const PERMANENT_ITEMS = [MAIN_TABLE, ROULETTE_TABLE] as const;
type PermanentItem = (typeof PERMANENT_ITEMS)[number];

/** A dialog about tables, or a table to go to. */
export type TableItem = TableDialog | PermanentItem;

export const TABLE_ITEM_LABELS: Readonly<Record<TableItem, string>> = {
  lobby: LOBBY,
  new: NEW_TABLE,
  join: "Join with a code",
  invite: "Invite",
  [MAIN_TABLE]: "Blackjack table",
  [ROULETTE_TABLE]: "Roulette table",
};

export const GAME_LABELS: Readonly<Record<GameName, string>> = {
  blackjack: "Blackjack",
  roulette: "Roulette",
};

export function isPermanentTable(table: string): table is PermanentItem {
  return table === MAIN_TABLE || table === ROULETTE_TABLE;
}

/** What the menu has for tables. Only a player with an account can use them, which nobody has at a local table. */
export function tableItems(
  hasAccount: boolean,
  table: string,
  isMissing: boolean,
): ReadonlyArray<TableItem> {
  if (!hasAccount) {
    return [];
  }
  const otherTables = PERMANENT_ITEMS.filter((item) => item !== table);
  return isMissing || isPermanentTable(table)
    ? ["lobby", "new", "join", ...otherTables]
    : ["lobby", "invite", "new", "join", ...otherTables];
}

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

/** What a table goes by in the lobby: its name, or its code when it has none. */
export function lobbyName({ code, name }: LobbyTable): string {
  return name ?? (isPermanentTable(code) ? TABLE_ITEM_LABELS[code] : code);
}

/** Where your money is, when this isn't the table that has it. */
export function moneyElsewhereText(table: string): string {
  return isPermanentTable(table)
    ? `Your credits are at the ${TABLE_ITEM_LABELS[table].toLowerCase()}.`
    : `Your credits are at table ${table}.`;
}

export function copyOutcomeText(isCopied: boolean): string {
  return isCopied
    ? "Link copied."
    : "Your browser didn’t copy it. Select the link and copy it yourself.";
}
