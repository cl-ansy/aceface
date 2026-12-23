export const MAIN_TABLE = "main";

// Any text in the code's place, since only the server knows which codes have a table.
const CODED_PATH = /^\/t\/([a-z\d]+)\/?$/i;

/** The table a page's path is for: a code in upper case, or `main`. */
export function tableAt(pathname: string): string {
  return CODED_PATH.exec(pathname)?.[1]?.toUpperCase() ?? MAIN_TABLE;
}

export function tablePath(table: string): string {
  return table === MAIN_TABLE ? "/" : `/t/${table}`;
}
