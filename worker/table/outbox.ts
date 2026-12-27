import type { GameName } from "../../apiContract.ts";
import { ledgerInsert, savedTopUp } from "../d1Money.ts";
import type { LedgerEntry } from "../d1Money.ts";

/** A round that's over, for its history. */
export type RoundEntry = {
  readonly kind: "round";
  readonly ref: string;
  readonly tableId: string;
  readonly endedAtSeconds: number;
  readonly summary: unknown;
  readonly players: ReadonlyArray<{
    readonly seat: number;
    readonly userId: string;
    readonly netCents: number;
  }>;
};

/** What a table has done and D1 doesn't have yet. */
export type OutboxEntry = LedgerEntry | RoundEntry;

export type OutboxItem = {
  readonly entry: OutboxEntry;
  /** How often it's been sent. */
  readonly attempts: number;
  /** When the alarm sends it again. */
  readonly dueAt: number;
};

export const RETRY_MS = 5000;
export const MAX_RETRY_MS = 300_000;
/** The table's row is capped at 8 MB. A blackjack round is under 6 kB. A roulette one with a bet on every spot at every seat is about 22 kB, and 33 kB with the longest amounts a message has room for. */
export const MAX_UNSENT_ROUNDS = 200;

export function newItem(entry: OutboxEntry, now: number): OutboxItem {
  return { entry, attempts: 0, dueAt: now + RETRY_MS };
}

/** How long to wait for a try before the next, twice as long each time. */
export function retryDelay(attempts: number): number {
  return Math.min(RETRY_MS * 2 ** attempts, MAX_RETRY_MS);
}

/** The item as it's sent once more. */
export function nextAttempt(item: OutboxItem, now: number): OutboxItem {
  return {
    ...item,
    attempts: item.attempts + 1,
    dueAt: now + retryDelay(item.attempts),
  };
}

/** Drops the oldest rounds past the cap, and never money. */
export function capRounds(items: ReadonlyArray<OutboxItem>): {
  readonly kept: ReadonlyArray<OutboxItem>;
  readonly dropped: ReadonlyArray<OutboxItem>;
} {
  const rounds = items.filter(({ entry }) => entry.kind === "round");
  const dropped = rounds.slice(
    0,
    Math.max(0, rounds.length - MAX_UNSENT_ROUNDS),
  );
  return { kept: items.filter((item) => !dropped.includes(item)), dropped };
}

/** Whose wallet an entry changes, or null for a round. */
export function walletOf(entry: OutboxEntry): string | null {
  return entry.kind === "round" ? null : entry.userId;
}

export type SendResult = {
  readonly recorded: ReadonlyArray<OutboxEntry>;
  readonly failures: ReadonlyArray<{
    readonly entry: OutboxEntry;
    readonly error: unknown;
  }>;
  /** Why the entries didn't go in together, or null when they did. */
  readonly batchError: unknown;
};

/**
 * Writes entries to D1, once each however often they're sent. When they don't
 * all go in together each goes alone, so one D1 won't take holds back only the
 * same player's later ones. A `cashOut` that landed before an earlier payment
 * or a marker's debt would say the player has settled up when they haven't.
 */
export async function sendEntries(
  db: D1Database,
  game: GameName,
  entries: ReadonlyArray<OutboxEntry>,
): Promise<SendResult> {
  try {
    await db.batch(entries.flatMap((entry) => insertsFor(db, game, entry)));
    return { recorded: entries, failures: [], batchError: null };
  } catch (error) {
    return { ...(await sendOneByOne(db, game, entries)), batchError: error };
  }
}

async function sendOneByOne(
  db: D1Database,
  game: GameName,
  entries: ReadonlyArray<OutboxEntry>,
): Promise<Omit<SendResult, "batchError">> {
  const recorded: Array<OutboxEntry> = [];
  const failures: Array<SendResult["failures"][number]> = [];
  for (const entry of entries) {
    const userId = walletOf(entry);
    if (
      userId !== null &&
      failures.some((failure) => walletOf(failure.entry) === userId)
    ) {
      continue;
    }
    try {
      await db.batch([...insertsFor(db, game, entry)]);
      recorded.push(entry);
    } catch (error) {
      failures.push({ entry, error });
    }
  }
  return { recorded, failures };
}

function insertsFor(
  db: D1Database,
  game: GameName,
  entry: OutboxEntry,
): ReadonlyArray<D1PreparedStatement> {
  if (entry.kind === "round") {
    return roundInserts(db, game, entry);
  }
  return entry.kind === "cashOut"
    ? [ledgerInsert(db, entry), savedTopUp(db, entry.userId)]
    : [ledgerInsert(db, entry)];
}

function roundInserts(
  db: D1Database,
  game: GameName,
  { ref, tableId, endedAtSeconds, summary, players }: RoundEntry,
): ReadonlyArray<D1PreparedStatement> {
  return [
    db
      .prepare(
        `INSERT INTO rounds (id, table_id, game, summary, ended_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (id) DO NOTHING`,
      )
      .bind(ref, tableId, game, JSON.stringify(summary), endedAtSeconds),
    ...players.map(({ seat, userId, netCents }) =>
      db
        .prepare(
          `INSERT INTO round_players (round_id, seat, user_id, net_cents)
           VALUES (?1, ?2, ?3, ?4)
           ON CONFLICT (round_id, seat) DO NOTHING`,
        )
        .bind(ref, seat, userId, netCents),
    ),
  ];
}
