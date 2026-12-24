import {
  blackjack,
  createTableRules,
  SEAT_COUNT,
} from "@aceface/engine/blackjack";

import { parseCode } from "./tableCodes.ts";

export const MAIN_TABLE = "main";

/** The table's one name, since a code can come in either case, or null for a name no table can have. */
export function tableName(text: string): string | null {
  return text === MAIN_TABLE ? text : parseCode(text);
}

/** The one place that says what each table plays. Whether a code's table exists is D1's to say. */
export function findTable(name: string) {
  if (tableName(name) !== name) {
    return null;
  }
  return {
    game: blackjack,
    gameName: "blackjack",
    rules: createTableRules(),
    seatCount: SEAT_COUNT,
    isPermanent: name === MAIN_TABLE,
  };
}
