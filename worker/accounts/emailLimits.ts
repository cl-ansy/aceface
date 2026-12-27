import type { Queryable } from "../postgres.ts";

export const MAX_PER_INBOX_HOUR = 5;
export const MAX_PER_INBOX_DAY = 10;
export const MAX_PER_IP_DAY = 20;
/** For everyone together, to hold down the Email Service's quota and bill. */
export const MAX_PER_DAY = 500;

export type EmailReservation = "reserved" | "tooManyEmails" | "dailyCapReached";

/**
 * Counts one email against every limit, or refuses it. An email that fails to
 * send still counts, or a failing address could be tried without end.
 */
export async function reserveEmail(
  client: Queryable,
  email: string,
  ip: string,
  now: Date,
): Promise<EmailReservation> {
  const { rows } = await client.query<{ reservation: EmailReservation }>(
    "SELECT reserve_email($1, $2, $3, $4, $5, $6, $7) AS reservation",
    [
      email,
      ip,
      now,
      MAX_PER_INBOX_HOUR,
      MAX_PER_INBOX_DAY,
      MAX_PER_IP_DAY,
      MAX_PER_DAY,
    ],
  );
  const [row] = rows;
  if (row === undefined) {
    throw new Error("reserve_email gave no answer");
  }
  return row.reservation;
}
