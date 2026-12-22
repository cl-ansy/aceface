import { ledgerInsert } from "./money.ts";
import type { LedgerEntry } from "./money.ts";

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

export type SendResult = {
  readonly recorded: ReadonlyArray<OutboxEntry>;
  readonly failures: ReadonlyArray<{
    readonly entry: OutboxEntry;
    readonly error: unknown;
  }>;
};

/**
 * Writes entries to D1, once each however often they're sent. When they don't
 * all go in together each goes alone, so one D1 won't take holds back only its
 * own sitting: a `cashOut` ends it, so it can't land before an earlier payment.
 */
export async function sendEntries(
  db: D1Database,
  entries: ReadonlyArray<OutboxEntry>,
): Promise<SendResult> {
  try {
    await db.batch(entries.flatMap((entry) => insertsFor(db, entry)));
    return { recorded: entries, failures: [] };
  } catch {
    return sendOneByOne(db, entries);
  }
}

async function sendOneByOne(
  db: D1Database,
  entries: ReadonlyArray<OutboxEntry>,
): Promise<SendResult> {
  const recorded: Array<OutboxEntry> = [];
  const failures: Array<SendResult["failures"][number]> = [];
  for (const entry of entries) {
    if (failures.some((failure) => failure.entry.ref === entry.ref)) {
      continue;
    }
    try {
      await db.batch([...insertsFor(db, entry)]);
      recorded.push(entry);
    } catch (error) {
      failures.push({ entry, error });
    }
  }
  return { recorded, failures };
}

function insertsFor(
  db: D1Database,
  entry: OutboxEntry,
): ReadonlyArray<D1PreparedStatement> {
  return entry.kind === "round"
    ? roundInserts(db, entry)
    : [ledgerInsert(db, entry)];
}

function roundInserts(
  db: D1Database,
  { ref, tableId, endedAtSeconds, summary, players }: RoundEntry,
): ReadonlyArray<D1PreparedStatement> {
  return [
    db
      .prepare(
        `INSERT INTO rounds (id, table_id, summary, ended_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (id) DO NOTHING`,
      )
      .bind(ref, tableId, JSON.stringify(summary), endedAtSeconds),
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
