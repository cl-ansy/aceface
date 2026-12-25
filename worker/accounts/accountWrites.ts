import { z } from "zod";

import { LINK_PURPOSES } from "../../apiContract.ts";
import { savedGrants } from "../money.ts";

const LINK_SECONDS = 60 * 60;

/** What a link is for. Its token's row holds this. */
const accountLinkSchema = z.object({
  purpose: z.enum(LINK_PURPOSES),
  userId: z.string(),
  email: z.string(),
});

export type AccountLink = z.infer<typeof accountLinkSchema>;

/** Stores a link's token hashed, so a reader of the database can't use it. */
export async function storeLink(
  db: D1Database,
  link: AccountLink,
  token: string,
): Promise<void> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LINK_SECONDS * 1000);
  await db.batch([
    db
      .prepare(`DELETE FROM "verification" WHERE "expiresAt" <= ?1`)
      .bind(now.toISOString()),
    db
      .prepare(
        `INSERT INTO "verification"
           ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt")
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
      )
      .bind(
        crypto.randomUUID(),
        await tokenHash(token),
        JSON.stringify(link),
        expiresAt.toISOString(),
        now.toISOString(),
      ),
  ]);
}

/** What a link is for, or null once it's used or too old. */
export async function findLink(
  db: D1Database,
  token: string,
): Promise<AccountLink | null> {
  const value = await db
    .prepare(
      `SELECT "value" FROM "verification"
       WHERE "identifier" = ?1 AND "expiresAt" > ?2`,
    )
    .bind(await tokenHash(token), new Date().toISOString())
    .first<string>("value");
  return value === null ? null : accountLinkSchema.parse(JSON.parse(value));
}

/**
 * Does what a link is for, in one batch. A guest becomes a saved player, with
 * no debt and a low balance topped up. Either way the account gets the password,
 * and loses every session but the one given, its other links and the guesses at
 * its old password. The account row goes first and the rest need it, so nothing
 * changes when the link is used or its guest has been saved. False then.
 */
export async function finishLink(
  db: D1Database,
  link: AccountLink,
  token: string,
  passwordHash: string,
  keptSessionToken: string,
): Promise<boolean> {
  const { purpose, userId, email } = link;
  const accountId = crypto.randomUUID();
  const now = new Date().toISOString();
  const isDone = `EXISTS (SELECT 1 FROM "account" WHERE "id" = ?1)`;
  const [inserted] = await db.batch([
    db
      .prepare(
        `INSERT INTO "account"
             ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
           SELECT ?1, "id", 'credential', "id", ?2, ?3, ?3
           FROM "user"
           WHERE "id" = ?4 AND "isAnonymous" = ?5
             AND EXISTS (SELECT 1 FROM "verification" WHERE "identifier" = ?6)`,
      )
      .bind(
        accountId,
        passwordHash,
        now,
        userId,
        purpose === "save" ? 1 : 0,
        await tokenHash(token),
      ),
    db
      .prepare(
        `DELETE FROM "account"
           WHERE "userId" = ?2 AND "providerId" = 'credential' AND "id" <> ?1
             AND ${isDone}`,
      )
      .bind(accountId, userId),
    db
      .prepare(
        `UPDATE "user"
           SET "email" = ?3, "emailVerified" = 1, "isAnonymous" = 0, "updatedAt" = ?4
           WHERE "id" = ?2 AND ${isDone}`,
      )
      .bind(accountId, userId, email, now),
    db
      .prepare(
        `DELETE FROM "session"
           WHERE "userId" = ?2 AND "token" <> ?3 AND ${isDone}`,
      )
      .bind(accountId, userId, keptSessionToken),
    db
      .prepare(`DELETE FROM password_guesses WHERE email = ?2 AND ${isDone}`)
      .bind(accountId, email),
    db
      .prepare(`DELETE FROM "verification" WHERE "value" = ?2 AND ${isDone}`)
      .bind(accountId, JSON.stringify(link)),
    ...(purpose === "save" ? savedGrants(db, userId, accountId) : []),
  ]);
  return inserted?.meta.changes === 1;
}

/**
 * Ends a session that was made with a password that has changed since. False if
 * it did, or if the change already had. A change deletes the sessions it finds,
 * so one is either there for it to delete or is checked here after it.
 */
export async function keepSession(
  db: D1Database,
  sessionToken: string,
  passwordHash: string,
): Promise<boolean> {
  const [, kept] = await db.batch([
    db
      .prepare(
        `DELETE FROM "session"
         WHERE "token" = ?1
           AND NOT EXISTS (SELECT 1 FROM "account"
                           WHERE "userId" = "session"."userId" AND "password" = ?2)`,
      )
      .bind(sessionToken, passwordHash),
    db.prepare(`SELECT 1 FROM "session" WHERE "token" = ?1`).bind(sessionToken),
  ]);
  return kept?.results.length === 1;
}

export async function isSessionStored(
  db: D1Database,
  sessionId: string,
): Promise<boolean> {
  const row = await db
    .prepare(`SELECT 1 FROM "session" WHERE "id" = ?1`)
    .bind(sessionId)
    .first();
  return row !== null;
}

/**
 * Changes a password and ends every session but the one given, and the reset
 * links already sent, in one batch.
 * False, with nothing changed, when it's no longer the old one.
 */
export async function replacePassword(
  db: D1Database,
  userId: string,
  email: string,
  oldHash: string,
  newHash: string,
  keptSessionToken: string,
): Promise<boolean> {
  const resetLink: AccountLink = { purpose: "reset", userId, email };
  const [updated] = await db.batch([
    db
      .prepare(
        `UPDATE "account" SET "password" = ?3, "updatedAt" = ?4
         WHERE "userId" = ?1 AND "password" = ?2`,
      )
      .bind(userId, oldHash, newHash, new Date().toISOString()),
    db
      .prepare(
        `DELETE FROM "session"
         WHERE "userId" = ?1 AND "token" <> ?2
           AND EXISTS (SELECT 1 FROM "account"
                       WHERE "userId" = ?1 AND "password" = ?3)`,
      )
      .bind(userId, keptSessionToken, newHash),
    db
      .prepare(
        `DELETE FROM "verification"
         WHERE "value" = ?2
           AND EXISTS (SELECT 1 FROM "account"
                       WHERE "userId" = ?1 AND "password" = ?3)`,
      )
      .bind(userId, JSON.stringify(resetLink), newHash),
  ]);
  return updated?.meta.changes === 1;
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
