import { createRandomInt } from "@aceface/engine";

import { CODE_LENGTH, CODE_PREFIXES } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";

/** Without 0, O, 1, I and L, which look alike. */
const CODE_CHARACTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_PATTERN = new RegExp(
  `^(${Object.values(CODE_PREFIXES).join("|")})[${CODE_CHARACTERS}]{${CODE_LENGTH}}$`,
);
const DAY_SECONDS = 24 * 60 * 60;

export const MAX_TABLES_PER_PLAYER_DAY = 10;
export const MAX_TABLES_PER_IP_DAY = 20;

/** A table in the lobby, as D1 has it. */
export type ListedTable = {
  readonly code: string;
  readonly name: string | null;
  readonly seatsTaken: number;
};

const randomInt = createRandomInt((array) => crypto.getRandomValues(array));

/** The code as it's stored, whatever case it was typed in, or null when it can't be one. */
export function parseCode(text: string): string | null {
  const code = text.toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/**
 * Makes a table and gives its code, or null past a limit. A repeat, with the
 * same key, gets the first table as it was, whatever game it asks for. The
 * limits are in the insert's WHERE, so requests that arrive together can't all
 * pass. A table nobody has opened has no object to clean it up, so old ones go
 * here.
 */
export async function createTable(
  db: D1Database,
  creatorId: string,
  key: string,
  ip: string,
  name: string | null,
  game: GameName,
  now: Date,
): Promise<string | null> {
  const nowSeconds = toSeconds(now.getTime());
  for (;;) {
    const code = randomCode(game);
    const [, taken, , keyed] = await db.batch<{ code: string }>([
      db
        .prepare(
          "DELETE FROM tables WHERE last_visit_at IS NULL AND created_at <= ?1",
        )
        .bind(nowSeconds - DAY_SECONDS),
      selectTable(db, code),
      db
        .prepare(
          `INSERT INTO tables (code, creator_id, ip, created_at, is_listed, name, idempotency_key)
           SELECT ?1, ?2, ?3, ?4, 1, ?6, ?7
           WHERE (SELECT count(*) FROM tables
                  WHERE creator_id = ?2 AND created_at > ?5) < ${MAX_TABLES_PER_PLAYER_DAY}
             AND (SELECT count(*) FROM tables
                  WHERE ip = ?3 AND created_at > ?5) < ${MAX_TABLES_PER_IP_DAY}
           ON CONFLICT DO NOTHING`,
        )
        .bind(
          code,
          creatorId,
          ip,
          nowSeconds,
          nowSeconds - DAY_SECONDS,
          name,
          key,
        ),
      db
        .prepare(
          "SELECT code FROM tables WHERE creator_id = ?1 AND idempotency_key = ?2",
        )
        .bind(creatorId, key),
    ]);
    const made = keyed?.results[0];
    if (made !== undefined) {
      return made.code;
    }
    if (taken?.results.length === 0) {
      return null;
    }
  }
}

export async function hasTable(db: D1Database, code: string): Promise<boolean> {
  return (await selectTable(db, code).first()) !== null;
}

/**
 * Records that a player is about to open a table, or says there isn't one. It
 * has to come before their socket, since it's what keeps `removeTable` from
 * taking the table away under them.
 */
export async function visitTable(
  db: D1Database,
  code: string,
  userId: string,
  now: Date,
): Promise<boolean> {
  const [visited] = await db.batch([
    db
      .prepare(
        "UPDATE tables SET last_visit_at = ?2 WHERE code = ?1 RETURNING code",
      )
      .bind(code, toSeconds(now.getTime())),
    db
      .prepare(
        `INSERT INTO table_visits (user_id, code)
         SELECT ?2, code FROM tables WHERE code = ?1
         ON CONFLICT (user_id, code) DO NOTHING`,
      )
      .bind(code, userId),
  ]);
  return visited?.results.length === 1;
}

export async function visitedTables(
  db: D1Database,
  userId: string,
): Promise<ReadonlyArray<string>> {
  const { results } = await db
    .prepare("SELECT code FROM table_visits WHERE user_id = ?1")
    .bind(userId)
    .all<{ code: string }>();
  return results.map(({ code }) => code);
}

/** The listed tables with someone seated, most seated first, then newest. Past the limit the fullest are left out, since a full one can't be joined. */
export async function listedTables(
  db: D1Database,
  limit: number,
): Promise<ReadonlyArray<ListedTable>> {
  const { results } = await db
    .prepare(
      `SELECT code, name, seats_taken AS seatsTaken FROM (
         SELECT code, name, seats_taken, created_at FROM tables
         WHERE is_listed = 1 AND seats_taken > 0
         ORDER BY seats_taken, created_at DESC, code
         LIMIT ?1
       )
       ORDER BY seats_taken DESC, created_at DESC, code`,
    )
    .bind(limit)
    .all<ListedTable>();
  return results;
}

/** Says how many are seated, for the lobby. A table that's gone has no row to say it in, which is no error. */
export async function saveSeatsTaken(
  db: D1Database,
  code: string,
  seatsTaken: number,
): Promise<void> {
  await db
    .prepare("UPDATE tables SET seats_taken = ?2 WHERE code = ?1")
    .bind(code, seatsTaken)
    .run();
}

/**
 * Takes a table out of D1 unless someone has visited since it was vacated, and
 * says whether it's gone. One that an earlier try took is gone too.
 */
export async function removeTable(
  db: D1Database,
  code: string,
  vacatedAt: number,
): Promise<boolean> {
  const [, left] = await db.batch([
    db
      .prepare("DELETE FROM tables WHERE code = ?1 AND last_visit_at <= ?2")
      .bind(code, toSeconds(vacatedAt)),
    selectTable(db, code),
  ]);
  return left?.results.length === 0;
}

function selectTable(db: D1Database, code: string): D1PreparedStatement {
  return db.prepare("SELECT code FROM tables WHERE code = ?1").bind(code);
}

function randomCode(game: GameName): string {
  const characters = Array.from({ length: CODE_LENGTH }, () =>
    CODE_CHARACTERS.charAt(randomInt(CODE_CHARACTERS.length)),
  );
  return CODE_PREFIXES[game] + characters.join("");
}

function toSeconds(ms: number): number {
  return Math.floor(ms / 1000);
}
