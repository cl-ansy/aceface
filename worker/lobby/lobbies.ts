import { againOnDeadlock } from "../postgres.ts";
import type { Queryable } from "../postgres.ts";

/** When a lobby has enough people, and when there are too few free seats. */
export type LobbyLimits = {
  /** With this many people, a lobby gets only those who ask for it or have a seat there. */
  readonly fill: number;
  /** Under this many free seats, over every lobby below `fill`, another opens. */
  readonly lowSeats: number;
};

export type Placing = LobbyLimits & {
  readonly deployment: string;
  readonly userId: string;
  readonly wanted: string | null;
  /** The lobbies whose objects have turned this player away. */
  readonly refused: ReadonlyArray<string>;
  /** For the lobby this may open. */
  readonly newCode: string;
  readonly newFreeSeats: number;
  /** A lobby that has said nothing and been sent nobody since then is taken away, since its object is lost. */
  readonly lostBefore: Date;
  readonly now: Date;
};

export type Placement = {
  readonly code: string;
  /** Whether the player has money at one of its tables. */
  readonly hasSeat: boolean;
};

export type LobbyTableVisit = {
  readonly deployment: string;
  readonly lobbyCode: string;
  readonly tableName: string;
  /** Whether the config still has this table. */
  readonly isListed: boolean;
  readonly userId: string;
  readonly now: Date;
};

type PlacedRow =
  | { readonly lobby_code: string; readonly has_seat: boolean }
  | { readonly lobby_code: null; readonly has_seat: null };

/**
 * Picks a lobby for a player, or opens one, and keeps it from closing before
 * they get there. Null when it had to open one and `newCode` is taken.
 */
export async function placeInLobby(
  client: Queryable,
  placing: Placing,
): Promise<Placement | null> {
  const { rows } = await againOnDeadlock(() =>
    client.query<PlacedRow>(
      "SELECT * FROM place_in_lobby($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [
        placing.deployment,
        placing.userId,
        placing.wanted,
        placing.refused,
        placing.newCode,
        placing.newFreeSeats,
        placing.fill,
        placing.lowSeats,
        placing.lostBefore,
        placing.now,
      ],
    ),
  );
  const [placed] = rows;
  if (placed === undefined) {
    throw new Error("place_in_lobby gave no answer");
  }
  return placed.lobby_code === null
    ? null
    : { code: placed.lobby_code, hasSeat: placed.has_seat };
}

/**
 * Takes an empty lobby out of Postgres, and says whether it did. It stays when
 * someone has been sent there since it emptied, or when the others have too few
 * free seats. False too when it's already gone, which `reportLobby` can tell.
 */
export async function closeLobby(
  client: Queryable,
  deployment: string,
  code: string,
  emptySince: Date,
  { fill, lowSeats }: LobbyLimits,
): Promise<boolean> {
  const { rows } = await client.query<{ is_closed: boolean }>(
    "SELECT close_lobby($1, $2, $3, $4, $5) AS is_closed",
    [deployment, code, emptySince, fill, lowSeats],
  );
  return rows[0]?.is_closed === true;
}

/** Says how many people and free seats a lobby has, and whether it's still open. */
export async function reportLobby(
  client: Queryable,
  deployment: string,
  code: string,
  people: number,
  freeSeats: number,
  now: Date,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE lobbies SET people = $3, free_seats = $4, reported_at = $5
     WHERE deployment = $1 AND code = $2`,
    [deployment, code, people, freeSeats, now],
  );
  return rowCount === 1;
}

/**
 * Records that a player is about to open a lobby's table, or says they can't. A
 * table the config no longer has opens only for a player with money there. It has
 * to come before their socket, since it keeps the lobby from closing.
 */
export async function visitLobbyTable(
  client: Queryable,
  visit: LobbyTableVisit,
): Promise<boolean> {
  const { rows } = await client.query<{ is_there: boolean }>(
    `WITH visited AS (
       UPDATE lobbies SET last_visit_at = $6
       WHERE deployment = $1 AND code = $2 AND ($4::boolean OR EXISTS (
         SELECT FROM open_sittings WHERE user_id = $5 AND table_code = $3
       ))
       RETURNING code
     ), noted AS (
       INSERT INTO lobby_visits (user_id, object_name, lobby_code)
       SELECT $5, $3, code FROM visited
       ON CONFLICT DO NOTHING
     )
     SELECT EXISTS (SELECT FROM visited) AS is_there`,
    [
      visit.deployment,
      visit.lobbyCode,
      visit.tableName,
      visit.isListed,
      visit.userId,
      visit.now,
    ],
  );
  return rows[0]?.is_there === true;
}

/** Every lobby a player may be in. One where they've only been to a table counts, since it shows who's seated. */
export async function visitedLobbies(
  client: Queryable,
  deployment: string,
  userId: string,
): Promise<ReadonlyArray<string>> {
  const { rows } = await client.query<{ code: string }>(
    `SELECT DISTINCT code
     FROM lobby_visits JOIN lobbies ON code = lobby_code
     WHERE deployment = $1 AND user_id = $2`,
    [deployment, userId],
  );
  return rows.map(({ code }) => code);
}

/** The names of every lobby table a player may have open. */
export async function visitedLobbyTables(
  client: Queryable,
  deployment: string,
  userId: string,
): Promise<ReadonlyArray<string>> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT object_name AS name
     FROM lobby_visits JOIN lobbies ON code = lobby_code
     WHERE deployment = $1 AND user_id = $2 AND object_name <> lobby_code`,
    [deployment, userId],
  );
  return rows.map(({ name }) => name);
}
