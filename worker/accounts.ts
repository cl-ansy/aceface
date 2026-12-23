import type { BetterAuthPlugin } from "better-auth";
import type { createAuthMiddleware } from "better-auth/api";
import {
  APIError,
  createAuthEndpoint,
  getAuthoritativeSessionFromCtx,
  getIP,
  isAPIError,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { generateRandomString, signJWT, verifyJWT } from "better-auth/crypto";
import { z } from "zod";

import { sendEmail } from "./email.ts";
import type { EmailContent } from "./email.ts";
import { reserveEmail } from "./emailLimits.ts";
import { forgetGuesses, reserveGuess } from "./passwordGuesses.ts";
import { tellTables } from "./tellTables.ts";

const SAVE_PATH = "/save-account";
const SIGN_IN_PATH = "/sign-in/email";
const CORRECT_EMAIL_PATH = "/correct-email";
const SEND_CONFIRMATION_PATH = "/send-confirmation";
const CONFIRM_EMAIL_PATH = "/confirm-email";
const REQUEST_RESET_PATH = "/request-password-reset";
const RESET_PATH = "/reset-password";
const CHANGE_PASSWORD_PATH = "/change-password";

/** Every path that can send an email, and the one where a stranger can guess at a password. */
export const TURNSTILE_ACCOUNT_PATHS = [
  SAVE_PATH,
  SIGN_IN_PATH,
  CORRECT_EMAIL_PATH,
  SEND_CONFIRMATION_PATH,
  REQUEST_RESET_PATH,
];

export const ACCOUNT_PATHS = [
  ...TURNSTILE_ACCOUNT_PATHS,
  CONFIRM_EMAIL_PATH,
  RESET_PATH,
  CHANGE_PASSWORD_PATH,
];

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
const RESET_SECONDS = 60 * 60;
const RESET_TOKEN_LENGTH = 32;
const CONFIRM_SECONDS = 24 * 60 * 60;
const CONFIRM_PURPOSE = "confirmEmail";
/** The longest address SMTP can carry. */
const MAX_EMAIL_LENGTH = 254;
const UNKNOWN_IP = "unknown";
const LOCAL_HOSTNAMES: ReadonlySet<string> = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
]);
const EMAIL_TAKEN_MESSAGE = "UNIQUE constraint failed: user.email";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(MAX_EMAIL_LENGTH));
const newPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH)
  .max(MAX_PASSWORD_LENGTH);
const currentPasswordSchema = z.string().max(MAX_PASSWORD_LENGTH);

const saveBodySchema = z.strictObject({
  email: emailSchema,
  password: newPasswordSchema,
});
const signInBodySchema = z.strictObject({
  email: emailSchema,
  password: currentPasswordSchema,
});
const requestResetBodySchema = z.strictObject({ email: emailSchema });
const resetBodySchema = z.strictObject({
  token: z.string(),
  newPassword: newPasswordSchema,
});
const changePasswordBodySchema = z.strictObject({
  currentPassword: currentPasswordSchema,
  newPassword: newPasswordSchema,
});
const confirmBodySchema = z.strictObject({ token: z.string() });
const confirmTokenSchema = z.object({
  purpose: z.literal(CONFIRM_PURPOSE),
  userId: z.string(),
  email: z.string(),
});

type EndpointContext = Parameters<
  Parameters<typeof createAuthMiddleware>[0]
>[0];
type Session = NonNullable<
  Awaited<ReturnType<typeof getAuthoritativeSessionFromCtx>>
>;

/**
 * Accounts with an email and a password, which a guest's becomes by being
 * saved. The routes are ours, and four of them take the place of Better Auth's
 * by having its names, since it writes in steps that a request in between can
 * undo. Hashing, sessions and cookies are still its own.
 */
export function passwordAccounts(env: Env, origin: string) {
  async function sendConfirmation(
    ctx: EndpointContext,
    userId: string,
    email: string,
  ): Promise<void> {
    await reserve(env.DB, email, clientIp(ctx));
    const token = await signJWT(
      { purpose: CONFIRM_PURPOSE, userId, email },
      env.BETTER_AUTH_SECRET,
      CONFIRM_SECONDS,
    );
    await deliver(env.EMAIL, email, {
      kind: "confirmEmail",
      link: pageLink(origin, { confirm: token }),
    });
  }

  /** For a change that's done whether or not its email goes out. */
  async function isConfirmationSent(
    ...args: Parameters<typeof sendConfirmation>
  ): Promise<boolean> {
    try {
      await sendConfirmation(...args);
      return true;
    } catch (error) {
      if (isAPIError(error)) {
        return false;
      }
      throw error;
    }
  }

  async function countGuess(
    ctx: EndpointContext,
    email: string,
  ): Promise<void> {
    if (!(await reserveGuess(env.DB, email, clientIp(ctx), new Date()))) {
      throw APIError.from("TOO_MANY_REQUESTS", {
        code: "TOO_MANY_GUESSES",
        message: "Too many wrong passwords. Try again later.",
      });
    }
  }

  /** The stored hash, once the player has given the password it's of. */
  async function checkPassword(
    ctx: EndpointContext,
    user: Session["user"],
    password: string,
  ): Promise<string> {
    await countGuess(ctx, user.email);
    const credential = await ctx.context.internalAdapter.findCredentialAccount(
      user.id,
    );
    const hash = credential?.password;
    if (!hash || !(await ctx.context.password.verify({ hash, password }))) {
      throw wrongPassword();
    }
    await forgetGuesses(env.DB, user.email, clientIp(ctx));
    return hash;
  }

  return {
    id: "password-accounts",
    endpoints: {
      saveAccount: createAuthEndpoint(
        SAVE_PATH,
        { method: "POST" },
        async (ctx) => {
          const { session, user } = await requireSession(ctx);
          if (user.isAnonymous !== true) {
            throw alreadySaved();
          }
          const { email, password } = parseBody(saveBodySchema, ctx.body);
          const hash = await ctx.context.password.hash(password);
          if (!(await saveGuest(env.DB, user.id, email, hash))) {
            throw alreadySaved();
          }
          // The session is read from its cookie for the next few minutes.
          const saved = { ...user, email, isAnonymous: false };
          await setSessionCookie(ctx, { session, user: saved });
          return ctx.json({
            isLinkSent: await isConfirmationSent(ctx, user.id, email),
          });
        },
      ),
      correctEmail: createAuthEndpoint(
        CORRECT_EMAIL_PATH,
        { method: "POST" },
        async (ctx) => {
          const { session, user } = await requireUnconfirmed(ctx);
          const { email, password } = parseBody(signInBodySchema, ctx.body);
          const hash = await checkPassword(ctx, user, password);
          if (!(await replaceEmail(env.DB, user.id, email, hash))) {
            throw alreadyConfirmed();
          }
          await setSessionCookie(ctx, { session, user: { ...user, email } });
          return ctx.json({
            isLinkSent: await isConfirmationSent(ctx, user.id, email),
          });
        },
      ),
      sendConfirmation: createAuthEndpoint(
        SEND_CONFIRMATION_PATH,
        { method: "POST" },
        async (ctx) => {
          const { user } = await requireUnconfirmed(ctx);
          await sendConfirmation(ctx, user.id, user.email);
          return ctx.json({ status: true });
        },
      ),
      confirmEmail: createAuthEndpoint(
        CONFIRM_EMAIL_PATH,
        { method: "POST" },
        async (ctx) => {
          const { token } = parseBody(confirmBodySchema, ctx.body);
          const claim = confirmTokenSchema.safeParse(
            await verifyJWT(token, env.BETTER_AUTH_SECRET),
          );
          if (
            !claim.success ||
            !(await confirmEmail(env.DB, claim.data.userId, claim.data.email))
          ) {
            throw invalidToken();
          }
          return ctx.json({ status: true });
        },
      ),
      signInEmail: createAuthEndpoint(
        SIGN_IN_PATH,
        { method: "POST" },
        async (ctx) => {
          const { email, password } = parseBody(signInBodySchema, ctx.body);
          await countGuess(ctx, email);
          const { internalAdapter, password: passwords } = ctx.context;
          const found = await internalAdapter.findUserByEmail(email, {
            includeAccounts: true,
          });
          const hash = found?.accounts.find(
            ({ providerId }) => providerId === "credential",
          )?.password;
          if (!found || !hash) {
            // As slow as a wrong password, or the time would tell them apart.
            await passwords.hash(password);
            throw wrongEmailOrPassword();
          }
          if (!(await passwords.verify({ hash, password }))) {
            throw wrongEmailOrPassword();
          }
          await forgetGuesses(env.DB, email, clientIp(ctx));
          const session = await internalAdapter.createSession(found.user.id);
          if (!(await keepSession(env.DB, session.token, hash))) {
            throw wrongEmailOrPassword();
          }
          await setSessionCookie(ctx, { session, user: found.user });
          return ctx.json({ status: true });
        },
      ),
      requestPasswordReset: createAuthEndpoint(
        REQUEST_RESET_PATH,
        { method: "POST" },
        async (ctx) => {
          const { email } = parseBody(requestResetBodySchema, ctx.body);
          await reserve(env.DB, email, clientIp(ctx));
          const token = generateRandomString(RESET_TOKEN_LENGTH);
          const hasAccount = await storeResetToken(env.DB, email, token);
          await deliver(
            env.EMAIL,
            email,
            hasAccount
              ? {
                  kind: "resetPassword",
                  link: pageLink(origin, { reset: token, email }),
                }
              : { kind: "noAccount" },
          );
          return ctx.json({ status: true });
        },
      ),
      // It signs in at once, so guesses at the new password can't keep the
      // owner out.
      resetPassword: createAuthEndpoint(
        RESET_PATH,
        { method: "POST" },
        async (ctx) => {
          const { token, newPassword } = parseBody(resetBodySchema, ctx.body);
          const { internalAdapter, password } = ctx.context;
          const email = await resetTokenEmail(env.DB, token);
          const found =
            email === null
              ? null
              : await internalAdapter.findUserByEmail(email);
          if (!found) {
            throw invalidToken();
          }
          const { user } = found;
          const hash = await password.hash(newPassword);
          // Made before the reset, which keeps it, so nothing is left to fail
          // once the reset is done.
          const session = await internalAdapter.createSession(user.id);
          if (!(await resetPassword(env.DB, token, hash, session.token))) {
            await internalAdapter.deleteSession(session.token);
            throw invalidToken();
          }
          tellTables((table) => table.recheckSessions(user.id));
          await setSessionCookie(ctx, {
            session,
            user: { ...user, emailVerified: true },
          });
          return ctx.json({ status: true });
        },
      ),
      changePassword: createAuthEndpoint(
        CHANGE_PASSWORD_PATH,
        { method: "POST" },
        async (ctx) => {
          const { user } = await requireAccount(ctx);
          const { currentPassword, newPassword } = parseBody(
            changePasswordBodySchema,
            ctx.body,
          );
          const oldHash = await checkPassword(ctx, user, currentPassword);
          const { internalAdapter, password } = ctx.context;
          const hash = await password.hash(newPassword);
          const session = await internalAdapter.createSession(user.id);
          if (
            !(await replacePassword(
              env.DB,
              user.id,
              oldHash,
              hash,
              session.token,
            ))
          ) {
            await internalAdapter.deleteSession(session.token);
            throw wrongPassword();
          }
          tellTables((table) => table.recheckSessions(user.id));
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ status: true });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}

/**
 * A link to the page, with its token after the #, which a browser never sends,
 * so it stays out of request logs. The host is the request's own, and only our
 * hostnames reach the Worker. The scheme isn't, since a request can come over
 * plain HTTP.
 */
function pageLink(
  origin: string,
  params: Readonly<Record<string, string>>,
): string {
  const link = new URL(origin);
  if (!LOCAL_HOSTNAMES.has(link.hostname)) {
    link.protocol = "https:";
  }
  link.hash = new URLSearchParams(params).toString();
  return link.href;
}

/**
 * Gives a guest an email and a password in one batch, so they're never left
 * with one and not the other. The account row is the one Better Auth's own
 * setPassword writes. False once another request has saved them.
 */
async function saveGuest(
  db: D1Database,
  userId: string,
  email: string,
  passwordHash: string,
): Promise<boolean> {
  const now = new Date().toISOString();
  const [, inserted] = await refuseTakenEmail(
    db.batch([
      db
        .prepare(
          `UPDATE "user"
           SET "email" = ?2, "isAnonymous" = 0, "updatedAt" = ?3
           WHERE "id" = ?1 AND "isAnonymous" = 1`,
        )
        .bind(userId, email, now),
      db
        .prepare(
          `INSERT INTO "account"
             ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
           SELECT ?3, "id", 'credential', "id", ?4, ?5, ?5
           FROM "user"
           WHERE "id" = ?1 AND "email" = ?2
             AND NOT EXISTS (SELECT 1 FROM "account" WHERE "userId" = ?1)`,
        )
        .bind(userId, email, crypto.randomUUID(), passwordHash, now),
    ]),
  );
  return inserted?.meta.changes === 1;
}

/**
 * Changes an email that isn't confirmed, for whoever still has the password.
 * Links sent to the old address stop working with it, or a stranger who got
 * one could take the account. False once the email is confirmed.
 */
async function replaceEmail(
  db: D1Database,
  userId: string,
  email: string,
  passwordHash: string,
): Promise<boolean> {
  const [, updated] = await refuseTakenEmail(
    db.batch([
      db
        .prepare(
          `DELETE FROM "verification"
           WHERE "value" = (SELECT "email" FROM "user"
                            WHERE "id" = ?1 AND "emailVerified" = 0)
             AND EXISTS (SELECT 1 FROM "account"
                         WHERE "userId" = ?1 AND "password" = ?2)`,
        )
        .bind(userId, passwordHash),
      db
        .prepare(
          `UPDATE "user" SET "email" = ?2, "updatedAt" = ?3
           WHERE "id" = ?1 AND "emailVerified" = 0
             AND EXISTS (SELECT 1 FROM "account"
                         WHERE "userId" = ?1 AND "password" = ?4)`,
        )
        .bind(userId, email, new Date().toISOString(), passwordHash),
    ]),
  );
  return updated?.meta.changes === 1;
}

/** False when the player's email has changed since the link was sent. */
async function confirmEmail(
  db: D1Database,
  userId: string,
  email: string,
): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `UPDATE "user" SET "emailVerified" = 1, "updatedAt" = ?3
       WHERE "id" = ?1 AND "email" = ?2`,
    )
    .bind(userId, email, new Date().toISOString())
    .run();
  return meta.changes === 1;
}

/**
 * Ends a session that was made with a password that has changed since. False if
 * it did, or if the change already had. A change deletes the sessions it finds,
 * so one is either there for it to delete or is checked here after it.
 */
async function keepSession(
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

/**
 * Stores a reset link's token with the email it goes to, hashed, so a reader of
 * the database can't use it. False when no account has the email.
 */
async function storeResetToken(
  db: D1Database,
  email: string,
  token: string,
): Promise<boolean> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_SECONDS * 1000);
  const [, inserted] = await db.batch([
    db
      .prepare(`DELETE FROM "verification" WHERE "expiresAt" <= ?1`)
      .bind(now.toISOString()),
    db
      .prepare(
        `INSERT INTO "verification"
           ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt")
         SELECT ?1, ?2, "email", ?4, ?5, ?5
         FROM "user"
         WHERE "email" = ?3
           AND EXISTS (SELECT 1 FROM "account"
                       WHERE "userId" = "user"."id" AND "providerId" = 'credential')`,
      )
      .bind(
        crypto.randomUUID(),
        await tokenHash(token),
        email,
        expiresAt.toISOString(),
        now.toISOString(),
      ),
  ]);
  return inserted?.meta.changes === 1;
}

/** The email a reset link was sent to, or null once it's used or too old. */
async function resetTokenEmail(
  db: D1Database,
  token: string,
): Promise<string | null> {
  return db
    .prepare(
      `SELECT "value" FROM "verification"
       WHERE "identifier" = ?1 AND "expiresAt" > ?2`,
    )
    .bind(await tokenHash(token), new Date().toISOString())
    .first<string>("value");
}

/**
 * Gives the account that has the token's email a new password, in one batch.
 * The link proves the inbox, so it confirms the email too, and ends every
 * session but the one given, the email's other links and the guesses at the
 * old password. The token goes last, since the rest look the account up by it.
 * False, with nothing changed, when the token is gone.
 */
async function resetPassword(
  db: D1Database,
  token: string,
  passwordHash: string,
  keptSessionToken: string,
): Promise<boolean> {
  const identifier = await tokenHash(token);
  const now = new Date().toISOString();
  const tokenEmail = `(SELECT "value" FROM "verification" WHERE "identifier" = ?1)`;
  const tokenUserId = `(SELECT "id" FROM "user" WHERE "email" = ${tokenEmail})`;
  const [updated] = await db.batch([
    db
      .prepare(
        `UPDATE "account" SET "password" = ?2, "updatedAt" = ?3
         WHERE "providerId" = 'credential' AND "userId" = ${tokenUserId}`,
      )
      .bind(identifier, passwordHash, now),
    db
      .prepare(
        `UPDATE "user" SET "emailVerified" = 1, "updatedAt" = ?2
         WHERE "email" = ${tokenEmail}`,
      )
      .bind(identifier, now),
    db
      .prepare(
        `DELETE FROM "session" WHERE "userId" = ${tokenUserId} AND "token" <> ?2`,
      )
      .bind(identifier, keptSessionToken),
    db
      .prepare(`DELETE FROM password_guesses WHERE email = ${tokenEmail}`)
      .bind(identifier),
    db
      .prepare(`DELETE FROM "verification" WHERE "value" = ${tokenEmail}`)
      .bind(identifier),
  ]);
  return updated?.meta.changes === 1;
}

/**
 * Changes a password and ends every session but the one given, in one batch.
 * False, with nothing changed, when it's no longer the old one.
 */
async function replacePassword(
  db: D1Database,
  userId: string,
  oldHash: string,
  newHash: string,
  keptSessionToken: string,
): Promise<boolean> {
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

async function refuseTakenEmail<Result>(
  write: Promise<Result>,
): Promise<Result> {
  try {
    return await write;
  } catch (error) {
    if (error instanceof Error && error.message.includes(EMAIL_TAKEN_MESSAGE)) {
      throw APIError.from("CONFLICT", {
        code: "EMAIL_IN_USE",
        message: "Another account already has this email",
      });
    }
    throw error;
  }
}

function clientIp(ctx: EndpointContext): string {
  return getIP(ctx.headers ?? new Headers(), ctx.context.options) ?? UNKNOWN_IP;
}

function parseBody<Body>(schema: z.ZodType<Body>, value: unknown): Body {
  const body = schema.safeParse(value);
  if (!body.success) {
    const isEmail = body.error.issues[0]?.path[0] === "email";
    throw APIError.from("BAD_REQUEST", {
      code: isEmail ? "INVALID_EMAIL" : "INVALID_BODY",
      message: isEmail ? "Invalid email" : "Invalid body",
    });
  }
  return body.data;
}

/** From the database, since the cookie can outlive a sign-out. */
async function requireSession(ctx: EndpointContext): Promise<Session> {
  const session = await getAuthoritativeSessionFromCtx(ctx);
  if (session === null) {
    throw APIError.from("UNAUTHORIZED", {
      code: "UNAUTHORIZED",
      message: "Unauthorized",
    });
  }
  return session;
}

async function requireAccount(ctx: EndpointContext): Promise<Session> {
  const session = await requireSession(ctx);
  if (session.user.isAnonymous === true) {
    throw APIError.from("FORBIDDEN", {
      code: "NOT_SAVED",
      message: "A guest has no email or password",
    });
  }
  return session;
}

/** A confirmed email can't be changed. That needs its inbox's word, or a stolen session could take the account for good. */
async function requireUnconfirmed(ctx: EndpointContext): Promise<Session> {
  const session = await requireAccount(ctx);
  if (session.user.emailVerified) {
    throw alreadyConfirmed();
  }
  return session;
}

function wrongPassword(): APIError {
  return APIError.from("BAD_REQUEST", {
    code: "INVALID_PASSWORD",
    message: "Invalid password",
  });
}

function wrongEmailOrPassword(): APIError {
  return APIError.from("UNAUTHORIZED", {
    code: "INVALID_EMAIL_OR_PASSWORD",
    message: "Invalid email or password",
  });
}

function invalidToken(): APIError {
  return APIError.from("BAD_REQUEST", {
    code: "INVALID_TOKEN",
    message: "Invalid token",
  });
}

function alreadySaved(): APIError {
  return APIError.from("FORBIDDEN", {
    code: "ALREADY_SAVED",
    message: "This account already has an email",
  });
}

function alreadyConfirmed(): APIError {
  return APIError.from("FORBIDDEN", {
    code: "ALREADY_CONFIRMED",
    message: "This account's email is already confirmed",
  });
}

async function reserve(
  db: D1Database,
  email: string,
  ip: string,
): Promise<void> {
  const reservation = await reserveEmail(db, email, ip, new Date());
  if (reservation === "tooManyEmails") {
    throw APIError.from("TOO_MANY_REQUESTS", {
      code: "TOO_MANY_EMAILS",
      message: "Too many emails were requested. Try again later.",
    });
  }
  if (reservation === "dailyCapReached") {
    console.error("The daily email cap is reached");
    throw emailNotSent();
  }
}

async function deliver(
  sender: SendEmail,
  to: string,
  content: EmailContent,
): Promise<void> {
  try {
    await sendEmail(sender, to, content);
  } catch (error) {
    console.error(error);
    throw emailNotSent();
  }
}

function emailNotSent(): APIError {
  return APIError.from("SERVICE_UNAVAILABLE", {
    code: "EMAIL_NOT_SENT",
    message: "The email couldn't be sent. Try again later.",
  });
}
