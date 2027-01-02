import type { GameName } from "../../apiContract.ts";
import { againOnDeadlock } from "../postgres.ts";
import type { Queryable } from "../postgres.ts";

/** When a lobby has enough people, and when there are too few free seats. */
export type LobbyLimits = {
  /** With this many people, a lobby is picked only for those with a seat there. */
  readonly fill: number;
  /** Under this many free seats, over every lobby below `fill`, another opens. */
  readonly lowSeats: number;
};

/** A hosted lobby's tables, one entry for each. Null for a public one, which has the config's. */
export type LobbyGames = ReadonlyArray<GameName> | null;

export type Placing = LobbyLimits & {
  readonly deployment: string;
  readonly userId: string;
  /** The lobbies whose objects have turned this player away. */
  readonly refused: ReadonlyArray<string>;
  /** For the lobby this may open. */
  readonly newCode: string;
  readonly newFreeSeats: number;
  /** A lobby that has said nothing and been sent nobody since then is taken away, since its object is lost. A hosted one gets a day more. */
  readonly lostBefore: Date;
  readonly now: Date;
};

export type Placement = {
  readonly code: string;
  /** Whether the player has money at one of its tables. */
  readonly hasSeat: boolean;
  readonly games: LobbyGames;
};

export type Hosting = {
  readonly deployment: string;
  readonly newCode: string;
  readonly hostId: string;
  readonly hostIp: string;
  /** The same for a request that's sent again. */
  readonly requestKey: string;
  readonly name: string | null;
  readonly games: ReadonlyArray<GameName>;
  readonly freeSeats: number;
  readonly now: Date;
  readonly maxPerHostDay: number;
  readonly maxPerIpDay: number;
};

/** `codeTaken` is for the caller to draw another code and ask again. */
export type HostingAnswer =
  | { readonly outcome: "made" | "repeat"; readonly code: string }
  | { readonly outcome: "notSaved" | "tooManyLobbies" | "codeTaken" };

export type LobbyListing = {
  readonly deployment: string;
  /** Lists the one lobby with this code, empty or not, or every open one when it's null. */
  readonly code: string | null;
  /** How many people make a lobby full. */
  readonly cap: number;
  readonly limit: number;
  /** A hosted lobby whose object hasn't said how it is since then is left out. Its count can be of people who never got there. */
  readonly lostBefore: Date;
};

export type Closing = LobbyLimits & {
  readonly deployment: string;
  readonly code: string;
  /** When a public lobby has to have been empty since. */
  readonly emptySince: Date;
  /** The same for a hosted one. Postgres knows which it is, and the lobby's object may not yet. */
  readonly hostedEmptySince: Date;
};

/** A lobby in the list, as Postgres has it. */
export type ListedLobby = {
  readonly code: string;
  readonly name: string | null;
  readonly games: LobbyGames;
  readonly people: number;
  readonly freeSeats: number;
  readonly isFull: boolean;
};

export type LobbyTableVisit = {
  readonly deployment: string;
  readonly lobbyCode: string;
  readonly tableName: string;
  /** The table's game and its number in it, as `tableName` has them. */
  readonly game: GameName;
  readonly number: number;
  /** Whether the config still has this table, for a public lobby. */
  readonly isListed: boolean;
  readonly userId: string;
  readonly now: Date;
};

type PlacedRow =
  | {
      readonly lobby_code: string;
      readonly has_seat: boolean;
      readonly games: LobbyGames;
    }
  | {
      readonly lobby_code: null;
      readonly has_seat: null;
      readonly games: null;
    };

type HostedRow =
  | { readonly outcome: "made" | "repeat"; readonly lobby_code: string }
  | {
      readonly outcome: "notSaved" | "tooManyLobbies" | "codeTaken";
      readonly lobby_code: null;
    };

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
      "SELECT * FROM place_in_lobby($1, $2, NULL, $3, $4, $5, $6, $7, $8, $9)",
      [
        placing.deployment,
        placing.userId,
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
    : {
        code: placed.lobby_code,
        hasSeat: placed.has_seat,
        games: placed.games,
      };
}

/**
 * Records that a player is on their way to the lobby they asked for, which keeps
 * it from closing before they get there. Null when there's none with that code.
 * It isn't `placeInLobby`, which can count them into another lobby or open one.
 */
export async function visitLobby(
  client: Queryable,
  deployment: string,
  code: string,
  userId: string,
  now: Date,
): Promise<Placement | null> {
  const { rows } = await client.query<Placement>(
    `WITH visited AS (
       UPDATE lobbies SET last_visit_at = $4
       WHERE deployment = $1 AND code = $2
       RETURNING code, games
     ), noted AS (
       INSERT INTO lobby_visits (user_id, object_name, lobby_code)
       SELECT $3, code, code FROM visited
       ON CONFLICT DO NOTHING
     )
     SELECT code, games, EXISTS (
       SELECT FROM table_sessions
       WHERE user_id = $3 AND closed_at IS NULL
         AND starts_with(table_code, visited.code || '-')
     ) AS "hasSeat"
     FROM visited`,
    [deployment, code, userId, now],
  );
  return rows[0] ?? null;
}

/**
 * Makes a lobby for its host, who has to have saved their account. A repeat, with
 * the same key, gets the first lobby as it was, whatever it asks for.
 */
export async function createLobby(
  client: Queryable,
  hosting: Hosting,
): Promise<HostingAnswer> {
  const { rows } = await againOnDeadlock(() =>
    client.query<HostedRow>(
      "SELECT * FROM create_lobby($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
      [
        hosting.deployment,
        hosting.newCode,
        hosting.hostId,
        hosting.hostIp,
        hosting.requestKey,
        hosting.name,
        hosting.games,
        hosting.freeSeats,
        hosting.now,
        hosting.maxPerHostDay,
        hosting.maxPerIpDay,
      ],
    ),
  );
  const [hosted] = rows;
  if (hosted === undefined) {
    throw new Error("create_lobby gave no answer");
  }
  return hosted.lobby_code === null
    ? { outcome: hosted.outcome }
    : { outcome: hosted.outcome, code: hosted.lobby_code };
}

/**
 * The public lobbies and the hosted ones with someone in them, but not an empty
 * public one with no free seats, which is being closed by hand. Those with room
 * come first, then the most people, then the newest, so past the limit it's the
 * full ones that are left out.
 */
export async function listLobbies(
  client: Queryable,
  { deployment, code, cap, limit, lostBefore }: LobbyListing,
): Promise<ReadonlyArray<ListedLobby>> {
  const { rows } = await client.query<ListedLobby>(
    `SELECT code, name, games, people, free_seats AS "freeSeats",
       people >= $3 AS "isFull"
     FROM lobbies
     WHERE deployment = $1
       AND CASE WHEN $2::text IS NULL
         THEN CASE WHEN host_id IS NULL
           THEN people > 0 OR free_seats > 0
           ELSE people > 0 AND reported_at >= $5 END
         ELSE code = $2 END
     ORDER BY people >= $3, people DESC, opened_at DESC, code
     LIMIT $4`,
    [deployment, code, cap, limit, lostBefore],
  );
  return rows;
}

/**
 * Takes an empty lobby out of Postgres, and says whether it did. It stays when
 * someone has been sent there since it emptied, when someone has money at one of
 * its tables, or when the others have too few free seats, which a hosted lobby
 * doesn't wait for. False too when it's already gone, which `reportLobby` can tell.
 */
export async function closeLobby(
  client: Queryable,
  closing: Closing,
): Promise<boolean> {
  const { rows } = await client.query<{ is_closed: boolean }>(
    `SELECT close_lobby($1, $2,
       CASE WHEN host_id IS NULL THEN $3::timestamptz ELSE $4 END, $5, $6)
       AS is_closed
     FROM lobbies WHERE deployment = $1 AND code = $2`,
    [
      closing.deployment,
      closing.code,
      closing.emptySince,
      closing.hostedEmptySince,
      closing.fill,
      closing.lowSeats,
    ],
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
 * table that isn't one of the lobby's opens only for a player with money there. It
 * has to come before their socket, since it keeps the lobby from closing.
 */
export async function visitLobbyTable(
  client: Queryable,
  visit: LobbyTableVisit,
): Promise<boolean> {
  const { rows } = await client.query<{ is_there: boolean }>(
    `WITH visited AS (
       UPDATE lobbies SET last_visit_at = $6
       WHERE deployment = $1 AND code = $2 AND (
         CASE WHEN games IS NULL THEN $4::boolean
           ELSE cardinality(array_positions(games, $7::text)) >= $8 END
         OR EXISTS (
           SELECT FROM table_sessions
           WHERE user_id = $5 AND table_code = $3 AND closed_at IS NULL
         )
       )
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
      visit.game,
      visit.number,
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
