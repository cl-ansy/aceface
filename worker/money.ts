import { DEFAULT_TABLE_RULES, MARKER_CENTS } from "@aceface/engine/blackjack";

export const STARTING_GRANT_CENTS = 100_000;

/** The ledger's table id for money that moves at no table. */
const NO_TABLE = "wallet";
const SIGNUP_REF = "signup";

/**
 * Under one minimum bet, as the engine's canTakeMarker has it for a seat. A
 * wallet is all a player has until a table can hold their money (#46), which
 * then has to count here as well.
 */
const IS_BROKE = `balance_cents < ${DEFAULT_TABLE_RULES.minBetCents}`;

export type Wallet = {
  readonly balanceCents: number;
  readonly debtCents: number;
};

export type Refusal =
  | "notBroke"
  | "moreThanDebt"
  | "insufficientFunds"
  | "keyReused"
  | "alreadyBankruptToday";

export type MoneyResult =
  | {
      readonly ok: true;
      /** False when an earlier request had already made this movement. */
      readonly applied: boolean;
      readonly wallet: Wallet;
    }
  | { readonly ok: false; readonly reason: Refusal };

type WalletKind = "marker" | "repayment" | "bankruptcy";
type WalletRow = Wallet & { readonly isBroke: 0 | 1 };
type Moved = MovedRow & { readonly applied: boolean };
type MovedRow = WalletRow & {
  /** Null when no ledger entry has the movement's key. */
  readonly entryBalanceChangeCents: number | null;
};

/** The player's wallet, opened with the starting grant the first time. */
export async function openWallet(
  db: D1Database,
  userId: string,
): Promise<Wallet> {
  const wallet = await selectWallet(db, userId).first<WalletRow>();
  if (wallet !== null) {
    return walletFrom(wallet);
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
 * Clears the debt and brings the balance back to the starting grant, only
 * while the player is broke and once per UTC day.
 */
export async function declareBankruptcy(
  db: D1Database,
  userId: string,
  now: Date,
): Promise<MoneyResult> {
  const day = now.toISOString().slice(0, "YYYY-MM-DD".length);
  const moved = await move(
    db,
    userId,
    "bankruptcy",
    day,
    db
      .prepare(
        `INSERT INTO ledger
           (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
         SELECT user_id, ?2, ?3, 'bankruptcy', ?4 - balance_cents, -debt_cents
         FROM wallets WHERE user_id = ?1 AND ${IS_BROKE}
         ON CONFLICT (user_id, table_id, ref, kind) DO NOTHING
         RETURNING id`,
      )
      .bind(userId, NO_TABLE, day, STARTING_GRANT_CENTS),
  );
  if (moved.entryBalanceChangeCents === null) {
    return refused("notBroke");
  }
  // A bankruptcy that just applied leaves nobody broke, so this one is older.
  return moved.isBroke === 1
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
): Promise<Moved> {
  const [inserted, moved] = await db.batch<MovedRow>([
    insert,
    db
      .prepare(
        `SELECT balance_cents AS balanceCents, debt_cents AS debtCents,
           ${IS_BROKE} AS isBroke,
           balance_change_cents AS entryBalanceChangeCents
         FROM wallets LEFT JOIN ledger
           ON ledger.user_id = wallets.user_id
           AND table_id = ?2 AND ref = ?3 AND kind = ?4
         WHERE wallets.user_id = ?1`,
      )
      .bind(userId, NO_TABLE, ref, kind),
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
         ${IS_BROKE} AS isBroke
       FROM wallets WHERE user_id = ?1`,
    )
    .bind(userId);
}

function onlyRow<Row>(result: D1Result<Row> | undefined): Row {
  const row = result?.results[0];
  if (row === undefined) {
    throw new Error("The player has no wallet");
  }
  return row;
}

function walletFrom({ balanceCents, debtCents }: WalletRow): Wallet {
  return { balanceCents, debtCents };
}

function accepted(moved: Moved): MoneyResult {
  return { ok: true, applied: moved.applied, wallet: walletFrom(moved) };
}

function refused(reason: Refusal): MoneyResult {
  return { ok: false, reason };
}
