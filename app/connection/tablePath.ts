import { MAIN_TABLE, ROULETTE_TABLE } from "../../apiContract.ts";

export { MAIN_TABLE, ROULETTE_TABLE };

// Any text in the code's place, since only the server knows which codes have a
// table. It's left as the URL has it: decoding a bad escape throws.
const CODED_PATH = /^\/t\/([^/]+)\/?$/;

/** What an address calls the main table. Its stored name stays `main`, since its object and its players' money are kept under that. */
const MAIN_TABLE_ADDRESS = "blackjack";

/** The table a page's path is for: a code in upper case, `roulette` or `main`, which is at the root too. */
export function tableAt(pathname: string): string {
  const code = CODED_PATH.exec(pathname)?.[1]?.toUpperCase();
  switch (code) {
    case undefined:
    case MAIN_TABLE_ADDRESS.toUpperCase():
      return MAIN_TABLE;
    case ROULETTE_TABLE.toUpperCase():
      return ROULETTE_TABLE;
    default:
      return code;
  }
}

/** The part of an address that names a table. */
export function tableAddress(table: string): string {
  return table === MAIN_TABLE ? MAIN_TABLE_ADDRESS : table;
}

export function tablePath(table: string): string {
  return `/t/${tableAddress(table)}`;
}
