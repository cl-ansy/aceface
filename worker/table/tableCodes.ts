import { createRandomInt } from "@aceface/engine";

import { CODE_LENGTH, CODE_PREFIXES } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";
import { againOnDeadlock } from "../accounts/againOnDeadlock.ts";
import type { Queryable } from "../postgres.ts";

/** Without 0, O, 1, I and L, which look alike. */
const CODE_CHARACTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_PATTERN = new RegExp(
  `^(${Object.values(CODE_PREFIXES).join("|")})[${CODE_CHARACTERS}]{${CODE_LENGTH}}$`,
);

export const MAX_TABLES_PER_PLAYER_DAY = 10;
export const MAX_TABLES_PER_IP_DAY = 20;

/** A table in the lobby, as Postgres has it. */
export type ListedTable = {
  readonly code: string;
  readonly name: string | null;
  readonly seatsTaken: number;
};

type CreatedRow =
  | { readonly outcome: "made" | "repeat"; readonly table_code: string }
  | {
      readonly outcome: "tooManyTables" | "codeTaken";
      readonly table_code: null;
    };

const randomInt = createRandomInt((array) => crypto.getRandomValues(array));

/** The code as it's stored, whatever case it was typed in, or null when it can't be one. */
export function parseCode(text: string): string | null {
  const code = text.toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/**
 * Makes a table and gives its code, or null past a limit. A repeat, with the
 * same key, gets the first table as it was, whatever game it asks for. It also
 * clears out old tables nobody has opened, which have no object to do it.
 */
export async function createTable(
  client: Queryable,
  creatorId: string,
  key: string,
  ip: string,
  name: string | null,
  game: GameName,
  now: Date,
): Promise<string | null> {
  for (;;) {
    const code = randomCode(game);
    const { rows } = await againOnDeadlock(() =>
      client.query<CreatedRow>(
        "SELECT * FROM create_table($1, $2, $3, $4, $5, $6, $7, $8)",
        [
          code,
          creatorId,
          ip,
          key,
          name,
          now,
          MAX_TABLES_PER_PLAYER_DAY,
          MAX_TABLES_PER_IP_DAY,
        ],
      ),
    );
    const [created] = rows;
    if (created === undefined) {
      throw new Error("create_table gave no answer");
    }
    if (created.outcome !== "codeTaken") {
      return created.table_code;
    }
  }
}

export async function hasTable(
  client: Queryable,
  code: string,
): Promise<boolean> {
  const { rows } = await client.query(
    "SELECT FROM live_tables WHERE code = $1",
    [code],
  );
  return rows.length === 1;
}

/**
 * Records that a player is about to open a table, or says there isn't one. It
 * has to come before their socket, since it's what keeps `removeTable` from
 * taking the table away under them.
 */
export async function visitTable(
  client: Queryable,
  code: string,
  userId: string,
  now: Date,
): Promise<boolean> {
  const { rows } = await client.query<{ is_there: boolean }>(
    `WITH visited AS (
       UPDATE live_tables SET last_visit_at = $3
       WHERE code = $1 RETURNING code
     ), noted AS (
       INSERT INTO table_visits (user_id, code)
       SELECT $2, code FROM visited
       ON CONFLICT DO NOTHING
     )
     SELECT EXISTS (SELECT FROM visited) AS is_there`,
    [code, userId, now],
  );
  return rows[0]?.is_there === true;
}

export async function visitedTables(
  client: Queryable,
  userId: string,
): Promise<ReadonlyArray<string>> {
  const { rows } = await client.query<{ code: string }>(
    "SELECT code FROM table_visits WHERE user_id = $1",
    [userId],
  );
  return rows.map(({ code }) => code);
}

/** The tables with someone seated, most seated first, then newest. Past the limit the fullest are left out, since a full one can't be joined. */
export async function listedTables(
  client: Queryable,
  limit: number,
): Promise<ReadonlyArray<ListedTable>> {
  const { rows } = await client.query<ListedTable>(
    `SELECT code, name, seats_taken AS "seatsTaken" FROM (
       SELECT code, name, seats_taken, created_at FROM live_tables
       WHERE seats_taken > 0
       ORDER BY seats_taken, created_at DESC, code
       LIMIT $1
     ) AS emptiest
     ORDER BY seats_taken DESC, created_at DESC, code`,
    [limit],
  );
  return rows;
}

/** Says how many are seated, for the lobby. A table that's gone has no row to say it in, which is no error. */
export async function saveSeatsTaken(
  client: Queryable,
  code: string,
  seatsTaken: number,
): Promise<void> {
  await client.query(
    "UPDATE live_tables SET seats_taken = $2 WHERE code = $1",
    [code, seatsTaken],
  );
}

/**
 * Takes a table out of Postgres unless someone has visited since it was
 * vacated, and says whether it's gone. One that an earlier try took is gone too.
 */
export async function removeTable(
  client: Queryable,
  code: string,
  vacatedAt: number,
): Promise<boolean> {
  const { rowCount } = await client.query(
    "DELETE FROM live_tables WHERE code = $1 AND last_visit_at <= $2",
    [code, new Date(vacatedAt)],
  );
  // In a statement of its own, since one with the delete would read what was there before a visit it waited for.
  return rowCount === 1 || !(await hasTable(client, code));
}

function randomCode(game: GameName): string {
  const characters = Array.from({ length: CODE_LENGTH }, () =>
    CODE_CHARACTERS.charAt(randomInt(CODE_CHARACTERS.length)),
  );
  return CODE_PREFIXES[game] + characters.join("");
}
