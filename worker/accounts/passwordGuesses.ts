import { GUESS_WINDOW_SECONDS } from "../../apiContract.ts";
import type { Queryable } from "../postgres.ts";
import { againOnDeadlock } from "./againOnDeadlock.ts";

/** From one IP at one email. Below the email's own limit, so one stranger can't use that up and lock its owner out. */
export const MAX_GUESSES_PER_EMAIL_AND_IP = 5;
/** At one email, from everywhere. */
export const MAX_GUESSES_PER_EMAIL = 20;
/** From one IP, at every email. */
export const MAX_GUESSES_PER_IP = 20;

/**
 * Counts one guess at a password against every limit before it's checked, or
 * refuses it. An email with no account counts the same, or the refusal would
 * tell which ones have accounts. Never in a caller's transaction, see
 * `againOnDeadlock`.
 */
export async function reserveGuess(
  client: Queryable,
  email: string,
  ip: string,
  now: Date,
): Promise<boolean> {
  const { rows } = await againOnDeadlock(() =>
    client.query<{ is_counted: boolean }>(
      "SELECT reserve_guess($1, $2, $3, $4, $5, $6, $7) AS is_counted",
      [
        email,
        ip,
        now,
        GUESS_WINDOW_SECONDS,
        MAX_GUESSES_PER_EMAIL_AND_IP,
        MAX_GUESSES_PER_EMAIL,
        MAX_GUESSES_PER_IP,
      ],
    ),
  );
  return rows[0]?.is_counted === true;
}

/**
 * Forgets one IP's guesses at an email, once it gives the right password. Never
 * in a caller's transaction, see `againOnDeadlock`.
 */
export async function forgetGuesses(
  client: Queryable,
  email: string,
  ip: string,
): Promise<void> {
  await againOnDeadlock(() =>
    client.query("DELETE FROM password_guesses WHERE email = $1 AND ip = $2", [
      email,
      ip,
    ]),
  );
}
