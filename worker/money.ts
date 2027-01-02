import { BROKE_BELOW_CENTS, MARKER_CENTS } from "@aceface/engine";
import type { PlayerWallet, ReportedWallet } from "@aceface/engine";
import { DatabaseError } from "pg";
import { z } from "zod";

import { STARTING_GRANT_CENTS } from "../apiContract.ts";
import type { GameName } from "../apiContract.ts";
import { NO_TABLE } from "./ledgerEntries.ts";
import { hasCode } from "./postgres.ts";
import type { Queryable } from "./postgres.ts";

/** What saving an account brings a lower balance up to. */
export const SAVED_BALANCE_CENTS = STARTING_GRANT_CENTS;

const SIGNUP_REF = "signup";

// https://www.postgresql.org/docs/current/errcodes-appendix.html
const FOREIGN_KEY_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";
const INVALID_TEXT = "22P02";

const uuidSchema = z.uuid();

export type Refusal =
  | "notBroke"
  | "moreThanDebt"
  | "insufficientFunds"
  | "keyReused"
  | "noDebt"
  | "alreadyBankruptToday";

export type MoneyResult =
  | {
      readonly ok: true;
      /** False when an earlier request had already made this movement. */
      readonly applied: boolean;
      readonly wallet: PlayerWallet;
    }
  | { readonly ok: false; readonly reason: Refusal };

export type MarkerResult =
  | MoneyResult
  | {
      readonly ok: false;
      readonly reason: "atTable";
      /** The table session that has the player's money, so its table says if they're broke. */
      readonly tableSession: LedgerTableSession;
    };

/** One player's stay at a table, as the ledger knows it. Its `ref` is the id of its row in `table_sessions`. */
export type LedgerTableSession = {
  readonly userId: string;
  readonly tableId: string;
  readonly ref: string;
};

/** A movement a table has already made and Postgres doesn't have yet. */
export type LedgerEntry = LedgerTableSession & {
  readonly kind: "marker" | "earlyCashOut" | "cashOut";
  readonly balanceChangeCents: number;
  readonly debtChangeCents: number;
  /** The table session a marker was lent in, which the schema requires on one lent at a seat. */
  readonly tableSessionId?: string;
};

type WalletRow = {
  readonly balance_cents: number;
  readonly debt_cents: number;
  readonly is_bankrupt_today: boolean;
  /** Null when the player has no money at a table. */
  readonly open_table_code: string | null;
};

type ReportedWalletRow = WalletRow & {
  readonly net_worth_cents: number;
  readonly peak_net_worth_cents: number;
  readonly rounds: number;
  readonly wagered_cents: number;
  readonly net_cents: number;
  readonly wins: number;
  readonly losses: number;
  readonly pushes: number;
  readonly biggest_win_cents: number;
};

type MovementRow = WalletRow & {
  readonly applied: boolean;
  /** Null when no ledger entry has the movement's key. */
  readonly entry_balance_change_cents: number | null;
  readonly table_session_id: string | null;
};

const WALLET_SQL = `
  SELECT wallets.balance_cents, wallets.debt_cents,
    EXISTS (
      SELECT FROM ledger
      WHERE ledger.user_id = wallets.user_id AND ledger.table_code = $2
        AND ledger.ref = $3 AND ledger.kind = 'bankruptcy'
    ) AS is_bankrupt_today,
    table_sessions.table_code AS open_table_code
  FROM wallets
  LEFT JOIN table_sessions
    ON table_sessions.user_id = wallets.user_id
    AND table_sessions.closed_at IS NULL
  WHERE wallets.user_id = $1
  -- A session with an early cash-out has only a hand left in it. Of the
  -- others, the earliest took the whole wallet.
  ORDER BY
    EXISTS (
      SELECT FROM ledger
      WHERE ledger.table_session_id = table_sessions.id
        AND ledger.kind = 'earlyCashOut'
    ),
    table_sessions.opened_at
  LIMIT 1`;

/** The player's wallet, or null before it's opened. */
export async function readWallet(
  client: Queryable,
  userId: string,
): Promise<PlayerWallet | null> {
  const { rows } = await client.query<WalletRow>(WALLET_SQL, [
    userId,
    NO_TABLE,
    utcDay(new Date()),
  ]);
  const [wallet] = rows;
  return wallet === undefined ? null : walletFrom(wallet);
}

/** The same as a table of this game reports it. */
export async function readReportedWallet(
  client: Queryable,
  userId: string,
  game: GameName,
): Promise<ReportedWallet | null> {
  const { rows } = await client.query<ReportedWalletRow>(
    `SELECT wallet.*,
       player_stats.net_worth_cents, player_stats.peak_net_worth_cents,
       coalesce(game_stats.rounds, 0) AS rounds,
       coalesce(game_stats.wagered_cents, 0) AS wagered_cents,
       coalesce(game_stats.net_cents, 0) AS net_cents,
       coalesce(game_stats.wins, 0) AS wins,
       coalesce(game_stats.losses, 0) AS losses,
       coalesce(game_stats.pushes, 0) AS pushes,
       coalesce(game_stats.biggest_win_cents, 0) AS biggest_win_cents
     FROM (${WALLET_SQL}) AS wallet
     JOIN player_stats ON player_stats.user_id = $1
     LEFT JOIN game_stats
       ON game_stats.user_id = $1 AND game_stats.game = $4`,
    [userId, NO_TABLE, utcDay(new Date()), game],
  );
  const [wallet] = rows;
  return wallet === undefined
    ? null
    : {
        ...walletFrom(wallet),
        netWorthCents: wallet.net_worth_cents,
        peakNetWorthCents: wallet.peak_net_worth_cents,
        gameStats: {
          rounds: wallet.rounds,
          wageredCents: wallet.wagered_cents,
          netCents: wallet.net_cents,
          wins: wallet.wins,
          losses: wallet.losses,
          pushes: wallet.pushes,
          biggestWinCents: wallet.biggest_win_cents,
        },
      };
}

/** The player's wallet, opened with the starting grant the first time. */
export async function openWallet(
  client: Queryable,
  userId: string,
): Promise<PlayerWallet> {
  const wallet = await readWallet(client, userId);
  if (wallet !== null) {
    return wallet;
  }
  await client.query(
    `INSERT INTO ledger
       (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
     VALUES ($1, $2, $3, 'grant', $4, 0)`,
    [userId, NO_TABLE, SIGNUP_REF, STARTING_GRANT_CENTS],
  );
  const opened = await readWallet(client, userId);
  if (opened === null) {
    throw new Error("The player has no wallet");
  }
  return opened;
}

/**
 * Lends one marker, only while the player is broke, or says which table session
 * has their money. The session comes from the same read as whether the key was
 * ever lent, so a marker that isn't lent yet can't have been lent in an
 * earlier one: its debt is in the ledger before that ends.
 */
export async function takeMarker(
  client: Queryable,
  userId: string,
  key: string,
): Promise<MarkerResult> {
  const moved = await move(
    client,
    userId,
    "SELECT * FROM take_marker($1, $2, $3, $4, $5)",
    [userId, key, utcDay(new Date()), BROKE_BELOW_CENTS, MARKER_CENTS],
  );
  if (moved.entry_balance_change_cents !== null) {
    return accepted(moved);
  }
  const { open_table_code: tableId, table_session_id: ref } = moved;
  return tableId === null || ref === null
    ? refused("notBroke")
    : { ok: false, reason: "atTable", tableSession: { userId, tableId, ref } };
}

/**
 * Records movements that have to happen, in order and once however often
 * they're sent. If one fails, none are written.
 */
export async function recordEntries(
  client: Queryable,
  entries: ReadonlyArray<LedgerEntry>,
): Promise<void> {
  const rows = entries.map(({ tableId, ...entry }) => ({
    ...entry,
    tableCode: tableId,
  }));
  await client.query("SELECT record_entries($1, $2)", [
    // pg would send an array as a Postgres array, not as JSON.
    JSON.stringify(rows),
    SAVED_BALANCE_CENTS,
  ]);
}

/**
 * Whether a movement of this player's, sent alone, failed in a way that sending
 * it again can't fix: they have no wallet, the table session isn't open or never was, or their id is
 * from before Postgres, which isn't a uuid. A table's own CHECK is never one,
 * since only a bug breaks it and a deploy can fix that.
 */
export function isMovementRefused(error: unknown, userId: string): boolean {
  return (
    hasCode(error, FOREIGN_KEY_VIOLATION) ||
    isRaisedByLedger(error) ||
    (hasCode(error, INVALID_TEXT) && !uuidSchema.safeParse(userId).success)
  );
}

/** The ledger's trigger raises a check violation with no constraint, and a CHECK's has its name. */
function isRaisedByLedger(error: unknown): boolean {
  return (
    error instanceof DatabaseError &&
    error.code === CHECK_VIOLATION &&
    error.constraint === undefined
  );
}

/**
 * Takes the whole wallet to a table and says how much that was, on a repeat too,
 * even after a refund. Null, with nothing taken, while the player has another
 * table session open or when this one's refund came before its buy-in ever landed.
 */
export async function buyIn(
  client: Queryable,
  { userId, tableId, ref }: LedgerTableSession,
): Promise<number | null> {
  const { rows } = await againOnCheckViolation(() =>
    client.query<{ cents: number | null }>(
      "SELECT buy_in($1, $2, $3) AS cents",
      [userId, tableId, ref],
    ),
  );
  return rows[0]?.cents ?? null;
}

/**
 * Gives back a buy-in whose player never sat. With none to give back it still
 * leaves a row, which keeps out a buy-in that's sent but hasn't arrived.
 */
export async function refundBuyIn(
  client: Queryable,
  { userId, tableId, ref }: LedgerTableSession,
): Promise<void> {
  try {
    await againOnCheckViolation(() =>
      client.query("SELECT refund($1, $2, $3, $4)", [
        userId,
        tableId,
        ref,
        SAVED_BALANCE_CENTS,
      ]),
    );
  } catch (error) {
    // The table session has paid out already, or the player has no wallet to give it back to.
    if (!isMovementRefused(error, userId)) {
      throw error;
    }
  }
}

/** Pays back any part of the debt from the balance. */
export async function repayDebt(
  client: Queryable,
  userId: string,
  key: string,
  amountCents: number,
): Promise<MoneyResult> {
  const moved = await move(
    client,
    userId,
    "SELECT * FROM repay_debt($1, $2, $3, $4)",
    [userId, key, amountCents, utcDay(new Date())],
  );
  if (moved.entry_balance_change_cents === null) {
    return refused(
      amountCents > moved.debt_cents ? "moreThanDebt" : "insufficientFunds",
    );
  }
  return moved.entry_balance_change_cents === -amountCents
    ? accepted(moved)
    : refused("keyReused");
}

/** Gives the player credits, or takes them when `cents` is negative, and records which admin did and why. */
export async function adjustBalance(
  client: Queryable,
  userId: string,
  key: string,
  cents: number,
  { adminId, reason }: { readonly adminId: string; readonly reason: string },
): Promise<MoneyResult | { readonly ok: false; readonly reason: "atTable" }> {
  const moved = await move(
    client,
    userId,
    "SELECT * FROM adjust_balance($1, $2, $3, $4, $5, $6)",
    [userId, key, cents, utcDay(new Date()), adminId, reason],
  );
  if (moved.entry_balance_change_cents === null) {
    return moved.open_table_code === null
      ? refused("insufficientFunds")
      : { ok: false, reason: "atTable" };
  }
  return moved.entry_balance_change_cents === cents
    ? accepted(moved)
    : refused("keyReused");
}

/**
 * Clears the debt and gives the starting grant again, only while the player is
 * broke and in debt, and once per UTC day.
 */
export async function declareBankruptcy(
  client: Queryable,
  userId: string,
  now: Date,
): Promise<MoneyResult> {
  const moved = await move(
    client,
    userId,
    "SELECT * FROM declare_bankruptcy($1, $2, $3, $4)",
    [userId, utcDay(now), BROKE_BELOW_CENTS, STARTING_GRANT_CENTS],
  );
  if (moved.entry_balance_change_cents === null) {
    return refused(moved.debt_cents === 0 ? "noDebt" : "notBroke");
  }
  // One that applied leaves no debt, now or before a retry. With a debt taken on since, this is a second one.
  return moved.debt_cents > 0
    ? refused("alreadyBankruptToday")
    : accepted(moved);
}

/** Runs a movement's function, which returns no row for a player with no wallet yet. They get one, and it runs again. */
async function move(
  client: Queryable,
  userId: string,
  sql: string,
  values: ReadonlyArray<string | number>,
): Promise<MovementRow> {
  const send = async () =>
    (await client.query<MovementRow>(sql, [...values])).rows[0];
  const moved = await send();
  if (moved !== undefined) {
    return moved;
  }
  await openWallet(client, userId);
  const movedOnceOpen = await send();
  if (movedOnceOpen === undefined) {
    throw new Error("The player has no wallet");
  }
  return movedOnceOpen;
}

/** Sends a call once more when the ledger refuses its row, since it may have read the ledger too early. */
async function againOnCheckViolation<Result>(
  send: () => Promise<Result>,
): Promise<Result> {
  try {
    return await send();
  } catch (error) {
    if (!hasCode(error, CHECK_VIOLATION)) {
      throw error;
    }
    return send();
  }
}

function walletFrom(row: WalletRow): PlayerWallet {
  return {
    balanceCents: row.balance_cents,
    debtCents: row.debt_cents,
    isBankruptToday: row.is_bankrupt_today,
    tableId: row.open_table_code,
  };
}

/** The day as a bankruptcy's ref has it. */
function utcDay(date: Date): string {
  return date.toISOString().slice(0, "YYYY-MM-DD".length);
}

function accepted(moved: MovementRow): MoneyResult {
  return { ok: true, applied: moved.applied, wallet: walletFrom(moved) };
}

function refused(reason: Refusal): MoneyResult {
  return { ok: false, reason };
}
