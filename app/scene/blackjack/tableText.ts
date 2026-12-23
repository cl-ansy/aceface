import { MAIN_TABLE } from "@/connection/tablePath";
import type { TableRequestFailure } from "@/session/tableRequests";
import type { JoinFailure, TableDialog } from "@/state/tableAtoms";

export const NEW_TABLE = "New table";
export const HAND_IN_THE_WAY = "Finish your hand first.";
export const SWITCH_FAILED = "You couldn’t leave this table. Try again.";

const NO_ANSWER = "No answer. Check your connection and try again.";
const FAILED = "Something went wrong. Refresh the page and try again.";

export type TableItem = TableDialog | "main";

export const TABLE_ITEM_LABELS: Readonly<Record<TableItem, string>> = {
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
    return ["new", "join"];
  }
  return isMissing
    ? ["new", "join", "main"]
    : ["new", "join", "invite", "main"];
}

export const NEW_TABLE_FAILURE_TEXT: Readonly<
  Record<TableRequestFailure, string>
> = {
  tooManyTables: "That’s all the new tables for today. Try again tomorrow.",
  noAnswer: NO_ANSWER,
  failed: FAILED,
};

export const JOIN_FAILURE_TEXT: Readonly<Record<JoinFailure, string>> = {
  missing: "No table has that code. Check it and try again.",
  alreadyHere: "You’re already at this table.",
  handInTheWay: HAND_IN_THE_WAY,
  notNow: SWITCH_FAILED,
  noAnswer: NO_ANSWER,
  failed: FAILED,
};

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
