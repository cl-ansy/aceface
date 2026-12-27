import { DatabaseError } from "pg";

// https://www.postgresql.org/docs/current/errcodes-appendix.html
const DEADLOCK_DETECTED = "40P01";

/**
 * Sends a call once more when Postgres ended it to break a deadlock, which rolls
 * it back whole. Two deletes of the same guesses can each wait for the other.
 * Never for a call in a caller's transaction, which that error has already ended.
 */
export async function againOnDeadlock<Result>(
  send: () => Promise<Result>,
): Promise<Result> {
  try {
    return await send();
  } catch (error) {
    if (!(error instanceof DatabaseError && error.code === DEADLOCK_DETECTED)) {
      throw error;
    }
    return send();
  }
}
