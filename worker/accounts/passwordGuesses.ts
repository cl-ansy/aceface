import { GUESS_WINDOW_SECONDS } from "../../apiContract.ts";

/** From one IP at one email. Below the email's own limit, so one stranger can't use that up and lock its owner out. */
export const MAX_GUESSES_PER_EMAIL_AND_IP = 5;
/** At one email, from everywhere. */
export const MAX_GUESSES_PER_EMAIL = 20;
/** From one IP, at every email. */
export const MAX_GUESSES_PER_IP = 20;

/**
 * Counts one guess at a password against every limit before it's checked, or
 * refuses it. The limits are in the insert's WHERE, so guesses that arrive
 * together can't all pass. An email with no account counts the same, or the
 * refusal would tell which ones have accounts.
 */
export async function reserveGuess(
  db: D1Database,
  email: string,
  ip: string,
  now: Date,
): Promise<boolean> {
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const [, inserted] = await db.batch([
    db
      .prepare("DELETE FROM password_guesses WHERE guessed_at <= ?1")
      .bind(nowSeconds - GUESS_WINDOW_SECONDS),
    db
      .prepare(
        `INSERT INTO password_guesses (email, ip, guessed_at)
         SELECT ?1, ?2, ?3
         WHERE (SELECT count(*) FROM password_guesses
                WHERE email = ?1 AND ip = ?2) < ${MAX_GUESSES_PER_EMAIL_AND_IP}
           AND (SELECT count(*) FROM password_guesses WHERE email = ?1) < ${MAX_GUESSES_PER_EMAIL}
           AND (SELECT count(*) FROM password_guesses WHERE ip = ?2) < ${MAX_GUESSES_PER_IP}`,
      )
      .bind(email, ip, nowSeconds),
  ]);
  return inserted?.meta.changes === 1;
}

/** Forgets one IP's guesses at an email, once it gives the right password. */
export async function forgetGuesses(
  db: D1Database,
  email: string,
  ip: string,
): Promise<void> {
  await db
    .prepare("DELETE FROM password_guesses WHERE email = ?1 AND ip = ?2")
    .bind(email, ip)
    .run();
}
