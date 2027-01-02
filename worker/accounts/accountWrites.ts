import { DatabaseError } from "pg";
import { z } from "zod";

import { LINK_PURPOSES, LINK_SECONDS } from "../../apiContract.ts";
import { SAVED_BALANCE_CENTS } from "../money.ts";
import { againOnDeadlock } from "../postgres.ts";
import type { Queryable } from "../postgres.ts";

// https://www.postgresql.org/docs/current/errcodes-appendix.html
const UNIQUE_VIOLATION = "23505";
const EMAIL_CONSTRAINT = "user_email_key";

/** What a link is for. Its token's row holds this. */
const accountLinkSchema = z.object({
  purpose: z.enum(LINK_PURPOSES),
  userId: z.string(),
  email: z.string(),
});

export type AccountLink = z.infer<typeof accountLinkSchema>;

/** Stores a link's token hashed, so a reader of the database can't use it. */
export async function storeLink(
  client: Queryable,
  link: AccountLink,
  token: string,
): Promise<void> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LINK_SECONDS * 1000);
  await client.query(`DELETE FROM "verification" WHERE "expiresAt" <= $1`, [
    now,
  ]);
  await client.query(
    `INSERT INTO "verification"
       ("identifier", "value", "expiresAt", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $4)`,
    [await tokenHash(token), storedValue(link), expiresAt, now],
  );
}

/** What a link is for, or null once it's used or too old. */
export async function findLink(
  client: Queryable,
  token: string,
): Promise<AccountLink | null> {
  const { rows } = await client.query<{ value: string }>(
    `SELECT "value" FROM "verification"
     WHERE "identifier" = $1 AND "expiresAt" > $2`,
    [await tokenHash(token), new Date()],
  );
  const [stored] = rows;
  return stored === undefined
    ? null
    : accountLinkSchema.parse(JSON.parse(stored.value));
}

/**
 * Does what a link is for. A guest becomes a saved player, with no debt and a
 * low balance topped up. Either way the account gets the password, and loses
 * every session but the one given, its other links and the guesses at its old
 * password. False, with nothing changed, when the link is used or its guest has
 * been saved. When another account has the email it fails with an error that
 * `isEmailTaken` knows. Never in a caller's transaction, see `againOnDeadlock`.
 */
export async function finishLink(
  client: Queryable,
  link: AccountLink,
  token: string,
  passwordHash: string,
  keptSessionToken: string,
): Promise<boolean> {
  const { purpose, userId, email } = link;
  const hash = await tokenHash(token);
  const { rows } = await againOnDeadlock(() =>
    client.query<{ is_done: boolean }>(
      "SELECT finish_link($1, $2, $3, $4, $5, $6, $7, $8) AS is_done",
      [
        purpose,
        userId,
        email,
        hash,
        passwordHash,
        keptSessionToken,
        new Date(),
        SAVED_BALANCE_CENTS,
      ],
    ),
  );
  return rows[0]?.is_done === true;
}

/** Whether `finishLink` failed because another account has the link's email. */
export function isEmailTaken(error: unknown): boolean {
  return (
    error instanceof DatabaseError &&
    error.code === UNIQUE_VIOLATION &&
    error.constraint === EMAIL_CONSTRAINT
  );
}

/**
 * Ends a session that was made with a password that has changed since. False if
 * it did, or if the change already had.
 */
export async function keepSession(
  client: Queryable,
  sessionToken: string,
  passwordHash: string,
): Promise<boolean> {
  const { rows } = await client.query<{ is_kept: boolean }>(
    "SELECT keep_session($1, $2) AS is_kept",
    [sessionToken, passwordHash],
  );
  return rows[0]?.is_kept === true;
}

/** Whether the session hasn't ended and its player isn't banned. */
export async function canSessionPlay(
  client: Queryable,
  sessionId: string,
): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT FROM "session" JOIN "user" ON "user"."id" = "session"."userId"
     WHERE "session"."id" = $1 AND "user"."banned" IS NOT TRUE`,
    [sessionId],
  );
  return rows.length === 1;
}

/**
 * Changes a password and ends every session but the one given, and the reset
 * links already sent. False, with nothing changed, when it's no longer the old
 * one.
 */
export async function replacePassword(
  client: Queryable,
  userId: string,
  email: string,
  oldHash: string,
  newHash: string,
  keptSessionToken: string,
): Promise<boolean> {
  const { rows } = await client.query<{ is_replaced: boolean }>(
    "SELECT replace_password($1, $2, $3, $4, $5, $6) AS is_replaced",
    [
      userId,
      oldHash,
      newHash,
      keptSessionToken,
      storedValue({ purpose: "reset", userId, email }),
      new Date(),
    ],
  );
  return rows[0]?.is_replaced === true;
}

/** Links for the same thing are found by this text, so its keys keep one order. */
function storedValue({ purpose, userId, email }: AccountLink): string {
  return JSON.stringify({ purpose, userId, email });
}

async function tokenHash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
