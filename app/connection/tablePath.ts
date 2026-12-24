import { MAIN_TABLE } from "../../apiContract.ts";

export { MAIN_TABLE };

// Any text in the code's place, since only the server knows which codes have a
// table. It's left as the URL has it: decoding a bad escape throws.
const CODED_PATH = /^\/t\/([^/]+)\/?$/;

/** The table a page's path is for: a code in upper case, or `main`. */
export function tableAt(pathname: string): string {
  return CODED_PATH.exec(pathname)?.[1]?.toUpperCase() ?? MAIN_TABLE;
}

export function tablePath(table: string): string {
  return table === MAIN_TABLE ? "/" : `/t/${table}`;
}
