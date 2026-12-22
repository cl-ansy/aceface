import type { PlayerWallet } from "@aceface/engine";
import { DEFAULT_TABLE_RULES, MARKER_CENTS } from "@aceface/engine/blackjack";

export const STARTING_GRANT_CENTS = 100_000;

/** The ledger's table id for money that moves at no table. */
const NO_TABLE = "wallet";
const SIGNUP_REF = "signup";

/**
 * Under one minimum bet, as the engine's canTakeMarker has it for a seat, and
 * no money at a table, which knows for itself when a seated player is broke.
 */
const IS_BROKE = `(balance_cents < ${DEFAULT_TABLE_RULES.minBetCents}
  AND NOT EXISTS (
    SELECT 1 FROM open_sittings
    WHERE open_sittings.user_id = wallets.user_id))`;

/** Whether the wallet's player went bankrupt on the UTC day in ?2, which is that entry's ref. */
const IS_BANKRUPT_TODAY = `EXISTS (
  SELECT 1 FROM ledger AS bankruptcies
  WHERE bankruptcies.user_id = wallets.user_id
    AND bankruptcies.table_id = '${NO_TABLE}'
    AND bankruptcies.ref = ?2
    AND bankruptcies.kind = 'bankruptcy')`;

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

/** One player's time in a seat, as the ledger knows it. */
export type LedgerSitting = {
  readonly userId: string;
  readonly tableId: string;
  readonly ref: string;
};

/** A movement a table has already made and D1 doesn't have yet. */
export type LedgerEntry = LedgerSitting & {
  readonly kind: "marker" | "earlyCashOut" | "cashOut";
  readonly balanceChangeCents: number;
  readonly debtChangeCents: number;
};

type WalletKind = "marker" | "repayment" | "bankruptcy";
type WalletRow = Omit<PlayerWallet, "isBankruptToday"> & {
  readonly isBankruptToday: 0 | 1;
  readonly isBroke: 0 | 1;
};
type Moved = MovedRow & { readonly applied: boolean };
type MovedRow = WalletRow & {
  /** Null when no ledger entry has the movement's key. */
  readonly entryBalanceChangeCents: number | null;
};

/** The player's wallet, or null before it's opened. */
export async function readWallet(
  db: D1Database,
  userId: string,
): Promise<PlayerWallet | null> {
  const wallet = await selectWallet(db, userId).first<WalletRow>();
  return wallet === null ? null : walletFrom(wallet);
}

/** The player's wallet, opened with the starting grant the first time. */
export async function openWallet(
  db: D1Database,
  userId: string,
): Promise<PlayerWallet> {
  const wallet = await readWallet(db, userId);
  if (wallet !== null) {
    return wallet;
  }
  const [, , opened] = await db.batch<WalletRow>([
    db
      .prepare(
        "INSERT INTO wallets (user_id) VALUES (?1) ON CONFLICT DO NOTHING",
      )
      .bind(userId),
    db
      .prepare(
        `INSERT INTO ledger
           (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
         VALUES (?1, ?2, ?3, 'grant', ?4, 0)
         ON CONFLICT (user_id, table_id, ref, kind) DO NOTHING`,
      )
      .bind(userId, NO_TABLE, SIGNUP_REF, STARTING_GRANT_CENTS),
    selectWallet(db, userId),
  ]);
  return walletFrom(onlyRow(opened));
}

/** Lends one marker, only while the player is broke. */
export async function takeMarker(
  db: D1Database,
  userId: string,
  key: string,
): Promise<MoneyResult> {
  const moved = await move(
    db,
    userId,
    "marker",
    key,
    db
      .prepare(
        `INSERT INTO ledger
           (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
         SELECT user_id, ?2, ?3, 'marker', ?4, ?4
         FROM wallets WHERE user_id = ?1 AND ${IS_BROKE}
         ON CONFLICT (user_id, table_id, ref, kind) DO NOTHING
         RETURNING id`,
      )
      .bind(userId, NO_TABLE, key, MARKER_CENTS),
  );
  return moved.entryBalanceChangeCents === null
    ? refused("notBroke")
    : accepted(moved);
}

/** A marker lent at a seat: the chips are already there, so only the debt moves. */
export function seatMarkerEntry(userId: string, key: string): LedgerEntry {
  return {
    userId,
    tableId: NO_TABLE,
    ref: key,
    kind: "marker",
    balanceChangeCents: 0,
    debtChangeCents: MARKER_CENTS,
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

/** Records a movement that has to happen, once however often it's sent. */
export function ledgerInsert(
  db: D1Database,
  entry: LedgerEntry,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO ledger
         (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (user_id, table_id, ref, kind) DO NOTHING`,
    )
    .bind(
      entry.userId,
      entry.tableId,
      entry.ref,
      entry.kind,
      entry.balanceChangeCents,
      entry.debtChangeCents,
    );
}

/** Takes the whole wallet to a table and says how much that was, or null once the sitting is refunded. */
export async function buyIn(
  db: D1Database,
  { userId, tableId, ref }: LedgerSitting,
): Promise<number | null> {
  const [, taken] = await db.batch<{ cents: number }>([
    db
      .prepare(
        `INSERT INTO ledger
           (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
         SELECT user_id, ?2, ?3, 'buyIn', -balance_cents, 0
         FROM wallets
         WHERE user_id = ?1 AND NOT EXISTS (
           SELECT 1 FROM ledger
           WHERE user_id = ?1 AND table_id = ?2 AND ref = ?3 AND kind = 'refund')
         ON CONFLICT (user_id, table_id, ref, kind) DO NOTHING`,
      )
      .bind(userId, tableId, ref),
    db
      .prepare(
        `SELECT -balance_change_cents AS cents FROM ledger
         WHERE user_id = ?1 AND table_id = ?2 AND ref = ?3 AND kind = 'buyIn'`,
      )
      .bind(userId, tableId, ref),
  ]);
  return taken?.results[0]?.cents ?? null;
}

/**
 * Gives back a buy-in whose player never sat. With none to give back it still
 * leaves a row, which keeps out a buy-in that's sent but hasn't arrived.
 */
export async function refundBuyIn(
  db: D1Database,
  { userId, tableId, ref }: LedgerSitting,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO ledger
         (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
       VALUES (?1, ?2, ?3, 'refund', coalesce((
         SELECT -balance_change_cents FROM ledger
         WHERE user_id = ?1 AND table_id = ?2 AND ref = ?3 AND kind = 'buyIn'
       ), 0), 0)
       ON CONFLICT (user_id, table_id, ref, kind) DO NOTHING`,
    )
    .bind(userId, tableId, ref)
    .run();
}

/**
 * Whether the marker with this key was ever lent, and the sitting the player's
 * money is at. One read has both, so a marker that isn't lent yet can't have
 * been lent in an earlier sitting: its debt is in the ledger before that ends.
 */
export async function markerAt(
  db: D1Database,
  userId: string,
  key: string,
): Promise<{
  readonly isLent: boolean;
  readonly sitting: LedgerSitting | null;
}> {
  const row = await db
    .prepare(
      `SELECT open_sittings.table_id AS tableId, open_sittings.ref AS ref,
         EXISTS (
           SELECT 1 FROM ledger
           WHERE user_id = ?1 AND table_id = ?2 AND ref = ?3 AND kind = 'marker'
         ) AS isLent
       FROM wallets LEFT JOIN open_sittings
         ON open_sittings.user_id = wallets.user_id
       WHERE wallets.user_id = ?1`,
    )
    .bind(userId, NO_TABLE, key)
    .first<{ tableId: string | null; ref: string | null; isLent: 0 | 1 }>();
  if (row === null) {
    return { isLent: false, sitting: null };
  }
  const { tableId, ref, isLent } = row;
  return {
    isLent: isLent === 1,
    sitting: tableId === null || ref === null ? null : { userId, tableId, ref },
  };
}

/** Pays back any part of the debt from the balance. */
export async function repayDebt(
  db: D1Database,
  userId: string,
  key: string,
  amountCents: number,
): Promise<MoneyResult> {
  const moved = await move(
    db,
    userId,
    "repayment",
    key,
    db
      .prepare(
        `INSERT INTO ledger
           (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
         SELECT user_id, ?2, ?3, 'repayment', -?4, -?4
         FROM wallets
         WHERE user_id = ?1 AND balance_cents >= ?4 AND debt_cents >= ?4
         ON CONFLICT (user_id, table_id, ref, kind) DO NOTHING
         RETURNING id`,
      )
      .bind(userId, NO_TABLE, key, amountCents),
  );
  if (moved.entryBalanceChangeCents === null) {
    return refused(
      amountCents > moved.debtCents ? "moreThanDebt" : "insufficientFunds",
    );
  }
  return moved.entryBalanceChangeCents === -amountCents
    ? accepted(moved)
    : refused("keyReused");
}

/**
 * Clears the debt and leaves the balance as it is, only while the player is
 * broke and once per UTC day. A marker is how they get credits to play on.
 */
export async function declareBankruptcy(
  db: D1Database,
  userId: string,
  now: Date,
): Promise<MoneyResult> {
  const day = utcDay(now);
  const moved = await move(
    db,
    userId,
    "bankruptcy",
    day,
    db
      .prepare(
        `INSERT INTO ledger
           (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
         SELECT user_id, ?2, ?3, 'bankruptcy', 0, -debt_cents
         FROM wallets WHERE user_id = ?1 AND debt_cents > 0 AND ${IS_BROKE}
         ON CONFLICT (user_id, table_id, ref, kind) DO NOTHING
         RETURNING id`,
      )
      .bind(userId, NO_TABLE, day),
    now,
  );
  if (moved.entryBalanceChangeCents === null) {
    return refused(moved.debtCents === 0 ? "noDebt" : "notBroke");
  }
  // One that applied, now or before a retry, leaves no debt. Broke with a new
  // debt, the player is asking for a second one, which only today's stands in the way of.
  return moved.isBroke === 1 && moved.debtCents > 0
    ? refused("alreadyBankruptToday")
    : accepted(moved);
}

/**
 * Runs one conditional ledger insert, which returns a row only if it applied,
 * then reads the wallet and the entry with the movement's key in the same
 * transaction. The entry is there if this call or an earlier one applied, and
 * missing if the insert's condition didn't hold.
 */
async function move(
  db: D1Database,
  userId: string,
  kind: WalletKind,
  ref: string,
  insert: D1PreparedStatement,
  now = new Date(),
): Promise<Moved> {
  const [inserted, moved] = await db.batch<MovedRow>([
    insert,
    db
      .prepare(
        `SELECT balance_cents AS balanceCents, debt_cents AS debtCents,
           ${IS_BROKE} AS isBroke, ${IS_BANKRUPT_TODAY} AS isBankruptToday,
           balance_change_cents AS entryBalanceChangeCents
         FROM wallets LEFT JOIN ledger
           ON ledger.user_id = wallets.user_id
           AND table_id = ?3 AND ref = ?4 AND kind = ?5
         WHERE wallets.user_id = ?1`,
      )
      .bind(userId, utcDay(now), NO_TABLE, ref, kind),
  ]);
  return {
    ...onlyRow(moved),
    applied: inserted !== undefined && inserted.results.length > 0,
  };
}

function selectWallet(db: D1Database, userId: string): D1PreparedStatement {
  return db
    .prepare(
      `SELECT balance_cents AS balanceCents, debt_cents AS debtCents,
         ${IS_BROKE} AS isBroke, ${IS_BANKRUPT_TODAY} AS isBankruptToday
       FROM wallets WHERE user_id = ?1`,
    )
    .bind(userId, utcDay(new Date()));
}

function onlyRow<Row>(result: D1Result<Row> | undefined): Row {
  const row = result?.results[0];
  if (row === undefined) {
    throw new Error("The player has no wallet");
  }
  return row;
}

function walletFrom({
  balanceCents,
  debtCents,
  isBankruptToday,
}: WalletRow): PlayerWallet {
  return { balanceCents, debtCents, isBankruptToday: isBankruptToday === 1 };
}

/** The day as a bankruptcy's ref has it. */
function utcDay(date: Date): string {
  return date.toISOString().slice(0, "YYYY-MM-DD".length);
}

function accepted(moved: Moved): MoneyResult {
  return { ok: true, applied: moved.applied, wallet: walletFrom(moved) };
}

function refused(reason: Refusal): MoneyResult {
  return { ok: false, reason };
}
