import {
  lobbyPath,
  lobbyPlaceAt,
  MAIN_TABLE,
  parseLobbyTable,
  ROULETTE_TABLE,
} from "../../apiContract.ts";

export { MAIN_TABLE, ROULETTE_TABLE };

/** Where a page is, by its address. */
export type Place = {
  /** The lobby's code, or null for any lobby. */
  readonly lobby: string | null;
  /** The table's name, or null for the lobby itself. */
  readonly table: string | null;
};

// Any text in the code's place, since only the server knows which codes have a
// table. It's left as the URL has it: decoding a bad escape throws.
const CODED_PATH = /^\/t\/([^/]+)\/?$/;

/** What an address calls the main table. Its stored name stays `main`, since its object and its players' money are kept under that. */
const MAIN_TABLE_ADDRESS = "blackjack";

/** The table outside a lobby that a path is for: a code in upper case, `roulette` or `main`. */
function ownTableAt(pathname: string): string | null {
  const code = CODED_PATH.exec(pathname)?.[1]?.toUpperCase();
  switch (code) {
    case undefined:
      return null;
    case MAIN_TABLE_ADDRESS.toUpperCase():
      return MAIN_TABLE;
    case ROULETTE_TABLE.toUpperCase():
      return ROULETTE_TABLE;
    default:
      return code;
  }
}

/** Where a page's path leads. One it doesn't know is any lobby, as the root is. */
export function placeAt(pathname: string): Place {
  return lobbyPlaceAt(pathname) ?? { lobby: null, table: ownTableAt(pathname) };
}

/** The path to a place. A lobby's table has its lobby in its name. */
export function placePath({ lobby, table }: Place): string {
  if (table === null) {
    return lobby === null ? "/" : lobbyPath(lobby);
  }
  if (parseLobbyTable(table) !== null) {
    return lobbyPath(table);
  }
  return `/t/${table === MAIN_TABLE ? MAIN_TABLE_ADDRESS : table}`;
}

export function isSamePlace(one: Place, other: Place): boolean {
  return one.lobby === other.lobby && one.table === other.table;
}
