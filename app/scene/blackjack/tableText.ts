import { MAIN_TABLE } from "@/connection/tablePath";
import { SESSION_ENDED_TEXT } from "@/session/request";
import type {
  LobbyTable,
  ReadFailure,
  TableRequestFailure,
} from "@/session/tableRequests";
import type { JoinFailure, Lobby, TableDialog } from "@/state/tableAtoms";

export const LOBBY = "Lobby";
export const NEW_TABLE = "New table";
export const REFRESHING = "Refreshing…";
export const HAND_IN_THE_WAY = "Finish your hand first.";
export const SWITCH_FAILED = "You couldn’t switch tables. Try again.";

const NO_ANSWER = "No answer. Check your connection and try again.";
const FAILED = "Something went wrong. Refresh the page and try again.";

export type TableItem = TableDialog | "main";

export const TABLE_ITEM_LABELS: Readonly<Record<TableItem, string>> = {
  lobby: LOBBY,
  new: NEW_TABLE,
  join: "Join with a code",
  invite: "Invite",
  main: "Main table",
};

/** What the menu has for tables. Only a player with an account can use them, which nobody has at a local table. */
export function tableItems(
  hasAccount: boolean,
  table: string,
  isMissing: boolean,
): ReadonlyArray<TableItem> {
  if (!hasAccount) {
    return [];
  }
  if (table === MAIN_TABLE) {
    return ["lobby", "new", "join"];
  }
  return isMissing
    ? ["lobby", "new", "join", "main"]
    : ["lobby", "invite", "new", "join", "main"];
}

export const NEW_TABLE_FAILURE_TEXT: Readonly<
  Record<TableRequestFailure, string>
> = {
  nameNotAllowed:
    "That name isn’t allowed. Use plain letters, numbers and spaces, with only '\u00a0&\u00a0!\u00a0?\u00a0- as punctuation, and no swearing.",
  tooManyTables: "That’s all the new tables for now. Try again in 24 hours.",
  noAnswer: NO_ANSWER,
  sessionEnded: SESSION_ENDED_TEXT,
  failed: FAILED,
};

export const JOIN_FAILURE_TEXT: Readonly<Record<JoinFailure, string>> = {
  missing: "No table has that code. Check it and try again.",
  alreadyHere: "You’re already at this table.",
  handInTheWay: HAND_IN_THE_WAY,
  notNow: SWITCH_FAILED,
  noAnswer: NO_ANSWER,
  sessionEnded: SESSION_ENDED_TEXT,
  failed: FAILED,
};

export const LOBBY_FAILURE_TEXT: Readonly<Record<ReadFailure, string>> = {
  noAnswer: NO_ANSWER,
  sessionEnded: SESSION_ENDED_TEXT,
  failed: FAILED,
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
  return name ?? (code === MAIN_TABLE ? TABLE_ITEM_LABELS.main : code);
}

/** Where your money is, when this isn't the table that has it. */
export function moneyElsewhereText(table: string): string {
  return table === MAIN_TABLE
    ? "Your credits are at the main table."
    : `Your credits are at table ${table}.`;
}

export function copyOutcomeText(isCopied: boolean): string {
  return isCopied
    ? "Link copied."
    : "Your browser didn’t copy it. Select the link and copy it yourself.";
}
