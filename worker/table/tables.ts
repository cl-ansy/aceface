import {
  blackjack,
  createTableRules,
  SEAT_COUNT,
} from "@aceface/engine/blackjack";

import { MAIN_TABLE } from "../../apiContract.ts";
import { parseCode } from "./tableCodes.ts";

export { MAIN_TABLE };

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
