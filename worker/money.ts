import { BROKE_BELOW_CENTS, MARKER_CENTS } from "@aceface/engine";
import type { PlayerWallet } from "@aceface/engine";
import { DatabaseError } from "pg";
import { z } from "zod";

import { STARTING_GRANT_CENTS } from "../apiContract.ts";
import { hasCode } from "./postgres.ts";
import type { Queryable } from "./postgres.ts";

/** What saving an account brings a lower balance up to. */
export const SAVED_BALANCE_CENTS = STARTING_GRANT_CENTS;

/** The ledger's table code for money that moves at no table. */
const NO_TABLE = "wallet";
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
      /** The sitting that has the player's money, so its table says if they're broke. */
      readonly sitting: LedgerSitting;
    };

/** One player's time in a seat, as the ledger knows it. */
export type LedgerSitting = {
  readonly userId: string;
  readonly tableId: string;
  readonly ref: string;
};

/** A movement a table has already made and Postgres doesn't have yet. */
export type LedgerEntry = LedgerSitting & {
  readonly kind: "marker" | "earlyCashOut" | "cashOut";
  readonly balanceChangeCents: number;
  readonly debtChangeCents: number;
  /** The sitting a marker was lent in, which the schema requires on one lent at a seat. */
  readonly sittingRef?: string;
};

type WalletRow = {
  readonly balance_cents: number;
  readonly debt_cents: number;
  readonly is_bankrupt_today: boolean;
  /** Null when the player has no money at a table. */
  readonly sitting_table_code: string | null;
};

type MovementRow = WalletRow & {
  readonly applied: boolean;
  /** Null when no ledger entry has the movement's key. */
  readonly entry_balance_change_cents: number | null;
  readonly sitting_ref: string | null;
};

/** The player's wallet, or null before it's opened. */
export async function readWallet(
  client: Queryable,
  userId: string,
): Promise<PlayerWallet | null> {
  const { rows } = await client.query<WalletRow>(
    `SELECT wallets.balance_cents, wallets.debt_cents,
       EXISTS (
         SELECT FROM ledger
         WHERE ledger.user_id = wallets.user_id AND ledger.table_code = $2
           AND ledger.ref = $3 AND ledger.kind = 'bankruptcy'
       ) AS is_bankrupt_today,
       open_sittings.table_code AS sitting_table_code
     FROM wallets
     LEFT JOIN open_sittings ON open_sittings.user_id = wallets.user_id
     WHERE wallets.user_id = $1
     -- A sitting with an early cash-out has only a hand left in it. Of the
     -- others, the earliest buy-in took the whole wallet.
     ORDER BY
       EXISTS (
         SELECT FROM ledger
         WHERE ledger.user_id = open_sittings.user_id
           AND ledger.table_code = open_sittings.table_code
           AND ledger.ref = open_sittings.ref AND ledger.kind = 'earlyCashOut'
       ),
       (
         SELECT id FROM ledger
         WHERE ledger.user_id = open_sittings.user_id
           AND ledger.table_code = open_sittings.table_code
           AND ledger.ref = open_sittings.ref AND ledger.kind = 'buyIn'
       )
     LIMIT 1`,
    [userId, NO_TABLE, utcDay(new Date())],
  );
  const [wallet] = rows;
  return wallet === undefined ? null : walletFrom(wallet);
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
 * Lends one marker, only while the player is broke, or says which sitting has
 * their money. The sitting comes from the same read as whether the key was
 * ever lent, so a marker that isn't lent yet can't have been lent in an
 * earlier sitting: its debt is in the ledger before that ends.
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
  const { sitting_table_code: tableId, sitting_ref: ref } = moved;
  return tableId === null || ref === null
    ? refused("notBroke")
    : { ok: false, reason: "atTable", sitting: { userId, tableId, ref } };
}

/** A marker lent at a seat: the chips are already there, so only the debt moves. */
export function seatMarkerEntry(
  sitting: LedgerSitting,
  key: string,
): LedgerEntry {
  return {
    userId: sitting.userId,
    tableId: NO_TABLE,
    ref: key,
    kind: "marker",
    balanceChangeCents: 0,
    debtChangeCents: MARKER_CENTS,
    sittingRef: sitting.ref,
  };
}

/** Money a table pays a player who left it. */
export function payoutEntry(
  sitting: LedgerSitting,
  kind: "earlyCashOut" | "cashOut",
  cents: number,
): LedgerEntry {
  return { ...sitting, kind, balanceChangeCents: cents, debtChangeCents: 0 };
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
 * it again can't fix: they have no wallet, the sitting isn't open, or their id is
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
 * sitting open or when this one's refund came before its buy-in ever landed.
 */
export async function buyIn(
  client: Queryable,
  { userId, tableId, ref }: LedgerSitting,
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
  { userId, tableId, ref }: LedgerSitting,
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
    // The sitting has paid out already, or the player has no wallet to give it back to.
    if (!isMovementRefused(error, userId)) {
      throw error;
    }
  }
}

/**
 * What saving an account is worth: a grant that clears the debt, and one that
 * tops the balance up. It goes in the transaction that saves the account, after
 * the account's row, and does nothing without that row.
 */
export async function savedGrants(
  client: Queryable,
  userId: string,
  accountId: string,
): Promise<void> {
  await client.query("SELECT saved_grants($1, $2, $3)", [
    userId,
    accountId,
    SAVED_BALANCE_CENTS,
  ]);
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
    tableId: row.sitting_table_code,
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
