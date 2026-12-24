import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import { z } from "zod";

import {
  AUTH_PATHS,
  LINK_EMAIL_PARAM,
  LINK_PLAYER_PARAM,
  LINK_PURPOSES,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "../../apiContract.ts";
import type { AccountBodies, OwnAccountErrorCode } from "../../apiContract.ts";
import { ipFrom } from "../clientIp.ts";
import { sendEmail } from "./email.ts";
import type { EmailContent } from "./email.ts";
import { reserveEmail } from "./emailLimits.ts";
import { savedGrants } from "../money.ts";
import { forgetGuesses, reserveGuess } from "./passwordGuesses.ts";
import { tellTables } from "../table/tellTables.ts";

/** The paths that send an email, and the one where a stranger can guess at a password. */
export const TURNSTILE_ACCOUNT_PATHS = [
  AUTH_PATHS.requestSave,
  AUTH_PATHS.requestReset,
  AUTH_PATHS.signIn,
];

export const ACCOUNT_PATHS = [
  ...TURNSTILE_ACCOUNT_PATHS,
  AUTH_PATHS.setPassword,
  AUTH_PATHS.changePassword,
  AUTH_PATHS.updateUser,
];

const LINK_SECONDS = 60 * 60;
const LINK_TOKEN_LENGTH = 32;
/** The longest address SMTP can carry. */
const MAX_EMAIL_LENGTH = 254;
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

const emailBodySchema = z.strictObject({
  email: emailSchema,
}) satisfies z.ZodType<
  AccountBodies["requestSave"] & AccountBodies["requestReset"]
>;
const signInBodySchema = z.strictObject({
  email: emailSchema,
  password: currentPasswordSchema,
}) satisfies z.ZodType<AccountBodies["signIn"]>;
const setPasswordBodySchema = z.strictObject({
  token: z.string(),
  newPassword: newPasswordSchema,
}) satisfies z.ZodType<AccountBodies["setPassword"]>;
const changePasswordBodySchema = z.strictObject({
  currentPassword: currentPasswordSchema,
  newPassword: newPasswordSchema,
}) satisfies z.ZodType<AccountBodies["changePassword"]>;
const usernameBodySchema = z.strictObject({
  username: z.string(),
}) satisfies z.ZodType<AccountBodies["updateUser"]>;
/** What a link is for. Its token's row holds this. */
const accountLinkSchema = z.object({
  purpose: z.enum(LINK_PURPOSES),
  userId: z.string(),
  email: z.string(),
});

type AccountLink = z.infer<typeof accountLinkSchema>;
type EndpointContext = Parameters<
  Parameters<typeof createAuthMiddleware>[0]
>[0];
type Session = NonNullable<
  Awaited<ReturnType<typeof getAuthoritativeSessionFromCtx>>
>;

/**
 * Accounts with an email and a password, which a guest's becomes once they set
 * a password from a link sent to the email. The routes are ours, and three of
 * them take the place of Better Auth's by having its names, since it writes in
 * steps that a request in between can undo. Hashing, sessions and cookies are
 * still its own.
 */
export function passwordAccounts(env: Env, origin: string) {
  async function sendLink(
    ctx: EndpointContext,
    kind: "save" | "reset" | "emailInUse",
    link: AccountLink,
  ): Promise<void> {
    await reserve(env.DB, link.email, clientIp(ctx));
    const token = generateRandomString(LINK_TOKEN_LENGTH);
    await storeLink(env.DB, link, token);
    await deliver(env.EMAIL, link.email, {
      kind,
      link: pageLink(origin, link, token),
    });
  }

  async function countGuess(
    ctx: EndpointContext,
    email: string,
  ): Promise<void> {
    if (!(await reserveGuess(env.DB, email, clientIp(ctx), new Date()))) {
      throw accountError("TOO_MANY_REQUESTS", {
        code: "TOO_MANY_GUESSES",
        message: "Too many wrong passwords. Try again later.",
      });
    }
  }

  return {
    id: "password-accounts",
    hooks: {
      before: [
        {
          matcher: ({ path }) => path === AUTH_PATHS.updateUser,
          handler: createAuthMiddleware(async (ctx) => {
            const { user } = await requireSession(ctx);
            if (user.isAnonymous === true) {
              throw notSaved();
            }
            if (typeof user.username === "string") {
              throw nameAlreadyPicked();
            }
            parseBody(usernameBodySchema, ctx.body);
          }),
        },
      ],
    },
    endpoints: {
      requestSave: createAuthEndpoint(
        AUTH_PATHS.requestSave,
        { method: "POST" },
        async (ctx) => {
          const { user } = await requireSession(ctx);
          if (user.isAnonymous !== true) {
            throw alreadySaved();
          }
          const { email } = parseBody(emailBodySchema, ctx.body);
          const taken =
            await ctx.context.internalAdapter.findUserByEmail(email);
          if (taken === null) {
            await sendLink(ctx, "save", {
              purpose: "save",
              userId: user.id,
              email,
            });
          } else {
            // Of use to the inbox's owner, or a stranger could use up its
            // emails with ones that aren't.
            await sendLink(ctx, "emailInUse", {
              purpose: "reset",
              userId: taken.user.id,
              email,
            });
          }
          return ctx.json({ status: true });
        },
      ),
      requestPasswordReset: createAuthEndpoint(
        AUTH_PATHS.requestReset,
        { method: "POST" },
        async (ctx) => {
          const { email } = parseBody(emailBodySchema, ctx.body);
          const found = await findCredential(ctx, email);
          if (found === null) {
            await reserve(env.DB, email, clientIp(ctx));
            await deliver(env.EMAIL, email, { kind: "noAccount" });
          } else {
            await sendLink(ctx, "reset", {
              purpose: "reset",
              userId: found.user.id,
              email,
            });
          }
          return ctx.json({ status: true });
        },
      ),
      // It signs in at once, so guesses at the new password can't keep the
      // owner out.
      setPassword: createAuthEndpoint(
        AUTH_PATHS.setPassword,
        { method: "POST" },
        async (ctx) => {
          const { token, newPassword } = parseBody(
            setPasswordBodySchema,
            ctx.body,
          );
          const link = await findLink(env.DB, token);
          if (link === null) {
            throw invalidToken();
          }
          const { userId, email } = link;
          const { internalAdapter, password } = ctx.context;
          const user = await internalAdapter.findUserById(userId);
          if (user === null) {
            throw invalidToken();
          }
          const isGuest = "isAnonymous" in user && user.isAnonymous === true;
          if (link.purpose === "save" && !isGuest) {
            throw alreadySaved();
          }
          const hash = await password.hash(newPassword);
          // Made before the write, which keeps it, so nothing is left to fail
          // once that's done.
          const session = await internalAdapter.createSession(userId);
          let isDone = false;
          try {
            isDone = await finishLink(env.DB, link, token, hash, session.token);
          } finally {
            if (!isDone) {
              await internalAdapter.deleteSession(session.token);
            }
          }
          if (!isDone) {
            throw invalidToken();
          }
          tellTables(env.DB, userId, (table) => table.recheckSessions(userId));
          const saved = { email, emailVerified: true, isAnonymous: false };
          await setSessionCookie(ctx, { session, user: { ...user, ...saved } });
          return ctx.json({ status: true });
        },
      ),
      signInEmail: createAuthEndpoint(
        AUTH_PATHS.signIn,
        { method: "POST" },
        async (ctx) => {
          const { email, password } = parseBody(signInBodySchema, ctx.body);
          await countGuess(ctx, email);
          const { internalAdapter, password: passwords } = ctx.context;
          const found = await findCredential(ctx, email);
          if (found === null) {
            // As slow as a wrong password, or the time would tell them apart.
            await passwords.hash(password);
            throw wrongEmailOrPassword();
          }
          const { user, hash } = found;
          if (!(await passwords.verify({ hash, password }))) {
            throw wrongEmailOrPassword();
          }
          await forgetGuesses(env.DB, email, clientIp(ctx));
          const session = await internalAdapter.createSession(user.id);
          if (!(await keepSession(env.DB, session.token, hash))) {
            throw wrongEmailOrPassword();
          }
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ status: true });
        },
      ),
      changePassword: createAuthEndpoint(
        AUTH_PATHS.changePassword,
        { method: "POST" },
        async (ctx) => {
          const { user } = await requireSession(ctx);
          if (user.isAnonymous === true) {
            throw notSaved();
          }
          const { currentPassword, newPassword } = parseBody(
            changePasswordBodySchema,
            ctx.body,
          );
          await countGuess(ctx, user.email);
          const { internalAdapter, password: passwords } = ctx.context;
          const oldHash = (await findCredential(ctx, user.email))?.hash;
          if (
            oldHash === undefined ||
            !(await passwords.verify({
              hash: oldHash,
              password: currentPassword,
            }))
          ) {
            throw wrongPassword();
          }
          await forgetGuesses(env.DB, user.email, clientIp(ctx));
          const hash = await passwords.hash(newPassword);
          const session = await internalAdapter.createSession(user.id);
          if (
            !(await replacePassword(
              env.DB,
              user.id,
              user.email,
              oldHash,
              hash,
              session.token,
            ))
          ) {
            await internalAdapter.deleteSession(session.token);
            throw wrongPassword();
          }
          tellTables(env.DB, user.id, (table) =>
            table.recheckSessions(user.id),
          );
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ status: true });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}

/** The player with this email and their password's hash, or null when no account has it. */
async function findCredential(ctx: EndpointContext, email: string) {
  const found = await ctx.context.internalAdapter.findUserByEmail(email, {
    includeAccounts: true,
  });
  const hash = found?.accounts.find(
    ({ providerId }) => providerId === "credential",
  )?.password;
  return found && hash ? { user: found.user, hash } : null;
}

/**
 * A link to the page. All it carries is after the #, which a browser never
 * sends, so it stays out of request logs. The host is the request's own, and
 * only our hostnames reach the Worker. The scheme isn't, since a request can
 * come over plain HTTP.
 */
function pageLink(origin: string, link: AccountLink, token: string): string {
  const url = new URL(origin);
  if (!LOCAL_HOSTNAMES.has(url.hostname)) {
    url.protocol = "https:";
  }
  url.hash = new URLSearchParams({
    [link.purpose]: token,
    [LINK_EMAIL_PARAM]: link.email,
    [LINK_PLAYER_PARAM]: link.userId,
  }).toString();
  return url.href;
}

/** Stores a link's token hashed, so a reader of the database can't use it. */
async function storeLink(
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
async function findLink(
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
async function finishLink(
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
  const [inserted] = await refuseTakenEmail(
    db.batch([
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
    ]),
  );
  return inserted?.meta.changes === 1;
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
 * Changes a password and ends every session but the one given, and the reset
 * links already sent, in one batch.
 * False, with nothing changed, when it's no longer the old one.
 */
async function replacePassword(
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

async function refuseTakenEmail<Result>(
  write: Promise<Result>,
): Promise<Result> {
  try {
    return await write;
  } catch (error) {
    if (error instanceof Error && error.message.includes(EMAIL_TAKEN_MESSAGE)) {
      throw accountError("CONFLICT", {
        code: "EMAIL_IN_USE",
        message: "Another account already has this email",
      });
    }
    throw error;
  }
}

function clientIp(ctx: EndpointContext): string {
  return ipFrom(ctx.headers ?? new Headers());
}

function parseBody<Body>(schema: z.ZodType<Body>, value: unknown): Body {
  const body = schema.safeParse(value);
  if (!body.success) {
    const isEmail = body.error.issues[0]?.path[0] === "email";
    throw accountError("BAD_REQUEST", {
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
    throw accountError("UNAUTHORIZED", {
      code: "UNAUTHORIZED",
      message: "Unauthorized",
    });
  }
  return session;
}

function accountError(
  status: Parameters<typeof APIError.from>[0],
  error: { readonly code: OwnAccountErrorCode; readonly message: string },
): APIError {
  return APIError.from(status, error);
}

function notSaved(): APIError {
  return accountError("FORBIDDEN", {
    code: "NOT_SAVED",
    message: "A guest has to save their account first",
  });
}

function wrongPassword(): APIError {
  return accountError("BAD_REQUEST", {
    code: "INVALID_PASSWORD",
    message: "Invalid password",
  });
}

function wrongEmailOrPassword(): APIError {
  return accountError("UNAUTHORIZED", {
    code: "INVALID_EMAIL_OR_PASSWORD",
    message: "Invalid email or password",
  });
}

function invalidToken(): APIError {
  return accountError("BAD_REQUEST", {
    code: "INVALID_TOKEN",
    message: "Invalid token",
  });
}

function alreadySaved(): APIError {
  return accountError("FORBIDDEN", {
    code: "ALREADY_SAVED",
    message: "This account already has an email",
  });
}

function nameAlreadyPicked(): APIError {
  return accountError("FORBIDDEN", {
    code: "NAME_ALREADY_PICKED",
    message: "This player already has a username",
  });
}

async function reserve(
  db: D1Database,
  email: string,
  ip: string,
): Promise<void> {
  const reservation = await reserveEmail(db, email, ip, new Date());
  if (reservation === "tooManyEmails") {
    throw accountError("TOO_MANY_REQUESTS", {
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
  return accountError("SERVICE_UNAVAILABLE", {
    code: "EMAIL_NOT_SENT",
    message: "The email couldn't be sent. Try again later.",
  });
}
