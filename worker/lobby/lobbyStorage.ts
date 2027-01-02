import type { GameName } from "../../apiContract.ts";
import type { LobbyGames } from "./lobbies.ts";
import type { TableTelling, Tellings } from "./lobbyView.ts";

export type StoredLobby = {
  /** The object's name, which one reached by its id isn't told. */
  readonly code: string;
  /** Since when nobody has been here, or null while someone is. */
  readonly emptySince: number | null;
  /** Null for a public lobby, and for a hosted one that has only heard from a table so far. */
  readonly games: LobbyGames;
  readonly tellings: Tellings;
  /** Whether it's being closed by hand, which takes nobody new and ends its tables. */
  readonly isClosing: boolean;
};

/** Each use starts with this, since a closed lobby's object can be asked for it again. */
function createIfMissing(sql: SqlStorage): void {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS lobby_record (
       id INTEGER PRIMARY KEY CHECK (id = 1),
       code TEXT NOT NULL,
       empty_since INTEGER,
       is_closing INTEGER
     ) STRICT;
     CREATE TABLE IF NOT EXISTS table_tellings (
       name TEXT PRIMARY KEY,
       telling TEXT NOT NULL
     ) STRICT;
     CREATE TABLE IF NOT EXISTS lobby_games (
       position INTEGER PRIMARY KEY,
       game TEXT NOT NULL
     ) STRICT`,
  );
  // Lobbies stored before it was a column.
  const closing = sql.exec(
    "SELECT 1 FROM pragma_table_info('lobby_record') WHERE name = 'is_closing'",
  );
  if (closing.toArray().length === 0) {
    sql.exec("ALTER TABLE lobby_record ADD COLUMN is_closing INTEGER");
  }
}

export function readLobby(sql: SqlStorage): StoredLobby | null {
  createIfMissing(sql);
  const [row] = sql
    .exec<{
      code: string;
      empty_since: number | null;
      is_closing: number | null;
    }>("SELECT code, empty_since, is_closing FROM lobby_record")
    .toArray();
  if (row === undefined) {
    return null;
  }
  const tellings = sql
    .exec<{ name: string; telling: string }>(
      "SELECT name, telling FROM table_tellings",
    )
    .toArray()
    .map(({ name, telling }) => [name, parseTelling(telling)] as const);
  const games = sql
    .exec<{ game: GameName }>("SELECT game FROM lobby_games ORDER BY position")
    .toArray()
    .map(({ game }) => game);
  return {
    code: row.code,
    emptySince: row.empty_since,
    games: games.length === 0 ? null : games,
    tellings: new Map(tellings),
    isClosing: row.is_closing === 1,
  };
}

export function saveLobby(
  sql: SqlStorage,
  code: string,
  emptySince: number | null,
): void {
  createIfMissing(sql);
  sql.exec(
    `INSERT INTO lobby_record (id, code, empty_since) VALUES (1, ?, ?)
     ON CONFLICT DO UPDATE SET empty_since = excluded.empty_since`,
    code,
    emptySince,
  );
}

export function saveClosing(sql: SqlStorage): void {
  createIfMissing(sql);
  sql.exec("UPDATE lobby_record SET is_closing = 1");
}

/** Keeps a hosted lobby's tables, which never change. */
export function saveGames(
  sql: SqlStorage,
  games: ReadonlyArray<GameName>,
): void {
  createIfMissing(sql);
  for (const [position, game] of games.entries()) {
    sql.exec(
      `INSERT INTO lobby_games (position, game) VALUES (?, ?)
       ON CONFLICT DO NOTHING`,
      position,
      game,
    );
  }
}

export function saveTelling(
  sql: SqlStorage,
  table: string,
  telling: TableTelling,
): void {
  createIfMissing(sql);
  sql.exec(
    `INSERT INTO table_tellings (name, telling) VALUES (?, ?)
     ON CONFLICT DO UPDATE SET telling = excluded.telling`,
    table,
    JSON.stringify(telling),
  );
}

function parseTelling(json: string): TableTelling {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only this file writes it
  return JSON.parse(json) as TableTelling;
}
