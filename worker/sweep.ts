export const ROUND_AGE_SECONDS = 30 * 24 * 60 * 60;
export const BATCH_ROWS = 100;
const MAX_BATCHES = 500;

/** Deletes finished rounds past their age and sessions past their expiry. */
export async function sweepOldRows(db: D1Database, now: Date): Promise<void> {
  const roundCutoff = Math.floor(now.getTime() / 1000) - ROUND_AGE_SECONDS;
  const oldRounds = `SELECT id FROM rounds WHERE ended_at <= ?1
                     ORDER BY ended_at, rowid LIMIT ?2`;
  const rounds = await deleteInBatches(db, [
    db
      .prepare(`DELETE FROM round_players WHERE round_id IN (${oldRounds})`)
      .bind(roundCutoff, BATCH_ROWS),
    db
      .prepare(`DELETE FROM rounds WHERE id IN (${oldRounds})`)
      .bind(roundCutoff, BATCH_ROWS),
  ]);
  const sessions = await deleteInBatches(db, [
    db
      .prepare(
        `DELETE FROM "session" WHERE "id" IN
           (SELECT "id" FROM "session" WHERE "expiresAt" <= ?1 LIMIT ?2)`,
      )
      .bind(now.toISOString(), BATCH_ROWS),
  ]);
  console.info(JSON.stringify({ log: "oldRowsDeleted", rounds, sessions }));
}

/**
 * Runs the statements as one batch at a time until nothing is left, and gives
 * how many rows the last statement deleted. After an error the next run carries
 * on from what's left.
 */
async function deleteInBatches(
  db: D1Database,
  statements: Array<D1PreparedStatement>,
): Promise<number> {
  let deleted = 0;
  try {
    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const results = await db.batch(statements);
      const changes = results.at(-1)?.meta.changes ?? 0;
      deleted += changes;
      if (changes < BATCH_ROWS) {
        break;
      }
    }
  } catch (error) {
    console.error(error);
  }
  return deleted;
}
