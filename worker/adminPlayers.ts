import { exports } from "cloudflare:workers";
import type { Pool } from "pg";
import { z } from "zod";

import { ADMIN_PAGE_ROWS, REMOVED_CLOSE_CODE } from "../apiContract.ts";
import type {
  AdminChangeRequest,
  AdminCredit,
  AdminFound,
  AdminFullRound,
  AdminPlayer,
  AdminRound,
} from "../apiContract.ts";
import { recheckSessions } from "./accounts/accounts.ts";
import { errorResponse } from "./errorResponse.ts";
import { adjustBalance } from "./money.ts";
import { POLICY_VIOLATION } from "./playerSockets.ts";
import type { Queryable } from "./postgres.ts";
import { CONFLICT, NO_CONTENT, NOT_FOUND } from "./status.ts";
import { tellLobbies, tellTables } from "./table/tellTables.ts";

type Adjustment = Extract<AdminChangeRequest, { action: "adjustCredits" }>;
export type PlayerChange = Extract<
  AdminChangeRequest,
  {
    action:
      | "adjustCredits"
      | "removePlayer"
      | "signOutPlayer"
      | "banPlayer"
      | "unbanPlayer";
  }
>;

const uuidSchema = z.uuid();

/** Makes the change and records it, or answers 404 for a player who isn't there. */
export async function changePlayer(
  pool: Pool,
  adminId: string,
  change: PlayerChange,
): Promise<Response> {
  switch (change.action) {
    case "adjustCredits":
      return adjustCredits(pool, adminId, change);
    case "removePlayer":
      return doneOr404(await removePlayer(pool, adminId, change));
    case "signOutPlayer":
      return doneOr404(await signOutPlayer(pool, adminId, change));
    case "banPlayer":
      return doneOr404(await banPlayer(pool, adminId, change));
    case "unbanPlayer":
      return doneOr404(await setBanned(pool, adminId, change, false));
  }
}

function doneOr404(isDone: boolean): Response {
  return new Response(null, { status: isDone ? NO_CONTENT : NOT_FOUND });
}

async function adjustCredits(
  pool: Pool,
  adminId: string,
  { target, reason, cents, key }: Adjustment,
): Promise<Response> {
  const { rowCount } = await pool.query(`SELECT FROM "user" WHERE "id" = $1`, [
    target,
  ]);
  if (rowCount === 0) {
    return doneOr404(false);
  }
  const adjusted = await adjustBalance(pool, target, key, cents, {
    adminId,
    reason,
  });
  if (!adjusted.ok) {
    return errorResponse(adjusted.reason, CONFLICT);
  }
  tellTables(target, (table) => table.reportWallet(target));
  return doneOr404(true);
}

/** Has the player leave every seat they're in. The row comes first, since a table can fail. */
async function removePlayer(
  pool: Pool,
  adminId: string,
  { action, target, reason }: PlayerChange,
): Promise<boolean> {
  const { rows } = await pool.query<{ table: string }>(
    `WITH seated AS (
       SELECT DISTINCT table_code FROM table_sessions
       WHERE user_id = $3::uuid AND closed_at IS NULL
     ), recorded AS (
       INSERT INTO admin_changes (admin_id, action, target, reason)
       SELECT $1::uuid, $2, $3::uuid::text, $4
       WHERE EXISTS (SELECT FROM seated)
     )
     SELECT table_code AS "table" FROM seated`,
    [adminId, action, target, reason],
  );
  await Promise.all(
    rows.map(({ table }) =>
      exports.TableObject.getByName(table).removePlayer(
        target,
        REMOVED_CLOSE_CODE,
      ),
    ),
  );
  return rows.length > 0;
}

async function signOutPlayer(
  client: Queryable,
  adminId: string,
  { action, target, reason }: PlayerChange,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `WITH ended AS (DELETE FROM "session" WHERE "userId" = $3)
     INSERT INTO admin_changes (admin_id, action, target, reason)
     SELECT $1::uuid, $2, "id"::text, $4 FROM "user" WHERE "id" = $3`,
    [adminId, action, target, reason],
  );
  if (rowCount === 0) {
    return false;
  }
  recheckSessions(target);
  return true;
}

async function banPlayer(
  client: Queryable,
  adminId: string,
  change: PlayerChange,
): Promise<boolean> {
  if (!(await setBanned(client, adminId, change, true))) {
    return false;
  }
  const { target } = change;
  // Only once Postgres has the ban, or a sit could still get its buy-in after this.
  tellTables(target, (table) => table.removePlayer(target, POLICY_VIOLATION));
  tellLobbies(target, (lobby) => lobby.recheckSessions(target));
  return true;
}

async function setBanned(
  client: Queryable,
  adminId: string,
  { action, target, reason }: PlayerChange,
  isBanned: boolean,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `WITH changed AS (
       UPDATE "user" SET "banned" = $5 WHERE "id" = $3 RETURNING "id"
     )
     INSERT INTO admin_changes (admin_id, action, target, reason)
     SELECT $1::uuid, $2, "id"::text, $4 FROM changed`,
    [adminId, action, target, reason, isBanned],
  );
  return rowCount === 1;
}

/** A player by their whole id or email. */
export async function findPlayer(
  client: Queryable,
  text: string,
): Promise<AdminFound> {
  const typed = text.trim();
  const { rows } = await client.query<{ id: string }>(
    uuidSchema.safeParse(typed).success
      ? `SELECT "id" FROM "user" WHERE "id" = $1`
      : `SELECT "id" FROM "user" WHERE "email" = lower($1)`,
    [typed],
  );
  return { playerId: rows[0]?.id ?? null };
}

type PlayerRow = Omit<
  AdminPlayer,
  "joinedAt" | "balanceCents" | "debtCents"
> & {
  readonly joinedAt: Date;
  /** Null, with no debt, before the player has a wallet. */
  readonly balanceCents: number | null;
  readonly debtCents: number | null;
};

export async function readPlayer(
  client: Queryable,
  id: string,
): Promise<AdminPlayer | null> {
  const { rows } = await client.query<PlayerRow>(
    `SELECT "user"."id", "user"."createdAt" AS "joinedAt",
       CASE WHEN "user"."isAnonymous" THEN NULL ELSE "user"."email" END AS email,
       coalesce("user"."username", "user"."name") AS name,
       "user"."banned" IS TRUE AS "isBanned",
       wallets.balance_cents AS "balanceCents", wallets.debt_cents AS "debtCents",
       ARRAY(
         SELECT table_code FROM table_sessions
         WHERE table_sessions.user_id = "user"."id" AND closed_at IS NULL
       ) AS "seatedAt"
     FROM "user"
     LEFT JOIN wallets ON wallets.user_id = "user"."id"
     WHERE "user"."id" = $1`,
    [id],
  );
  const [player] = rows;
  return player === undefined
    ? null
    : {
        ...player,
        joinedAt: player.joinedAt.toISOString(),
        balanceCents: player.balanceCents ?? 0,
        debtCents: player.debtCents ?? 0,
      };
}

/** A page of the player's ledger, oldest first, from after this row's id. */
export async function readCredits(
  client: Queryable,
  playerId: string,
  after: string,
): Promise<ReadonlyArray<AdminCredit>> {
  const { rows } = await client.query<
    Omit<AdminCredit, "at"> & { readonly at: Date }
  >(
    `SELECT id, created_at AS at, kind, table_code AS "table", ref,
       balance_change_cents AS "balanceChangeCents",
       debt_change_cents AS "debtChangeCents",
       balance_after_cents AS "balanceAfterCents",
       debt_after_cents AS "debtAfterCents"
     FROM ledger
     WHERE user_id = $1 AND id > $2
     ORDER BY id
     LIMIT $3`,
    [playerId, after, ADMIN_PAGE_ROWS],
  );
  return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
}

/** A page of the player's rounds, newest first, from before this row. */
export async function readRounds(
  client: Queryable,
  playerId: string,
  before: {
    readonly endedAt: string;
    readonly roundId: string;
    readonly seat: string;
  },
): Promise<ReadonlyArray<AdminRound>> {
  const { rows } = await client.query<
    Omit<AdminRound, "endedAt"> & { readonly endedAt: Date }
  >(
    `SELECT round_players.round_id AS "roundId",
       round_players.ended_at AS "endedAt", tables.game,
       tables.code AS "table", rounds.outcome, round_players.seat,
       round_players.wagered_cents AS "wageredCents",
       round_players.net_cents AS "netCents"
     FROM round_players
     JOIN rounds ON rounds.id = round_players.round_id
     JOIN tables ON tables.id = rounds.table_id
     WHERE round_players.user_id = $1
       AND (round_players.ended_at, round_players.round_id, round_players.seat)
         < ($2, $3, $4)
     ORDER BY round_players.ended_at DESC, round_players.round_id DESC,
       round_players.seat DESC
     LIMIT $5`,
    [playerId, before.endedAt, before.roundId, before.seat, ADMIN_PAGE_ROWS],
  );
  return rows.map((row) => ({ ...row, endedAt: row.endedAt.toISOString() }));
}

/** A round that's over, with its cards or bets. How much of the shoe was left is never in it, since that shoe can still be in play. */
export async function readRound(
  pool: Pool,
  roundId: string,
): Promise<AdminFullRound | null> {
  const [rounds, players] = await Promise.all([
    pool.query<Pick<AdminFullRound, "game" | "summary">>(
      `SELECT tables.game, round_details.summary
       FROM rounds
       JOIN tables ON tables.id = rounds.table_id
       LEFT JOIN round_details ON round_details.round_id = rounds.id
       WHERE rounds.id = $1`,
      [roundId],
    ),
    pool.query<AdminFullRound["players"][number]>(
      `SELECT round_players.seat, round_players.user_id AS "playerId",
         coalesce("user"."username", "user"."name") AS name,
         round_players.wagered_cents AS "wageredCents",
         round_players.net_cents AS "netCents"
       FROM round_players
       JOIN "user" ON "user"."id" = round_players.user_id
       WHERE round_players.round_id = $1
       ORDER BY round_players.seat`,
      [roundId],
    ),
  ]);
  const [round] = rounds.rows;
  return round === undefined
    ? null
    : // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a table stores its own game's summary
      ({ ...round, players: players.rows } as AdminFullRound);
}
