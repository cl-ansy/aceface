const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;

/**
 * Each code allows three guesses, so the limits on an inbox also cap how many
 * guesses anyone gets at one account's codes.
 */
export const MAX_PER_INBOX_HOUR = 5;
export const MAX_PER_INBOX_DAY = 10;
export const MAX_PER_IP_DAY = 20;
/** For everyone together, to hold down the Email Service's quota and bill. */
export const MAX_PER_DAY = 500;

export type EmailReservation = "reserved" | "tooManyEmails" | "dailyCapReached";

/**
 * Counts one email against every limit, or refuses it. The limits are in the
 * insert's WHERE, so two requests can't both take the last place. An email that
 * fails to send still counts: its code exists, and each code brings guesses.
 */
export async function reserveEmail(
  db: D1Database,
  email: string,
  ip: string,
  now: Date,
): Promise<EmailReservation> {
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const [, inserted, counted] = await db.batch<{ sentToday: number }>([
    db
      .prepare("DELETE FROM email_sends WHERE sent_at <= ?1")
      .bind(nowSeconds - DAY_SECONDS),
    db
      .prepare(
        `INSERT INTO email_sends (inbox, ip, sent_at)
         SELECT ?1, ?2, ?3
         WHERE (SELECT count(*) FROM email_sends
                WHERE inbox = ?1 AND sent_at > ?3 - ${HOUR_SECONDS}) < ${MAX_PER_INBOX_HOUR}
           AND (SELECT count(*) FROM email_sends WHERE inbox = ?1) < ${MAX_PER_INBOX_DAY}
           AND (SELECT count(*) FROM email_sends WHERE ip = ?2) < ${MAX_PER_IP_DAY}
           AND (SELECT count(*) FROM email_sends) < ${MAX_PER_DAY}`,
      )
      .bind(inboxOf(email), ip, nowSeconds),
    db.prepare("SELECT count(*) AS sentToday FROM email_sends"),
  ]);
  if (inserted?.meta.changes === 1) {
    return "reserved";
  }
  const sentToday = counted?.results[0]?.sentToday ?? 0;
  return sentToday >= MAX_PER_DAY ? "dailyCapReached" : "tooManyEmails";
}

/**
 * Many providers deliver a.b+anything@ to ab@, so one inbox has many addresses.
 * Two people sharing a limit by accident costs less than flooding one of them.
 */
function inboxOf(email: string): string {
  const at = email.lastIndexOf("@");
  const [mailbox = ""] = email.slice(0, at).split("+");
  return mailbox.replaceAll(".", "") + email.slice(at);
}
