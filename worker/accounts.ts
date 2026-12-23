import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
  getIP,
  isAPIError,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { signJWT, verifyJWT } from "better-auth/crypto";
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
const CONFIRM_SECONDS = 24 * 60 * 60;
const CONFIRM_PURPOSE = "confirmEmail";
/** The longest address SMTP can carry. */
const MAX_EMAIL_LENGTH = 254;
const UNKNOWN_IP = "unknown";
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

// Strict, since Better Auth's own routes take a URL to redirect to as well.
const saveBodySchema = z.strictObject({
  email: emailSchema,
  password: newPasswordSchema,
});
const signInBodySchema = z.strictObject({
  email: emailSchema,
  password: currentPasswordSchema,
});
const requestResetBodySchema = z.strictObject({ email: emailSchema });
const confirmBodySchema = z.strictObject({ token: z.string() });
const confirmTokenSchema = z.object({
  purpose: z.literal(CONFIRM_PURPOSE),
  userId: z.string(),
  email: z.string(),
});

type HookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];
type Session = NonNullable<
  Awaited<ReturnType<typeof getAuthoritativeSessionFromCtx>>
>;

/**
 * Accounts with an email and a password, which a guest's becomes by being
 * saved. Better Auth signs in, resets and changes a password, with hooks of
 * ours for the limits and the emails. Saving a guest and changing an email are
 * routes of ours, since its own either make a new user or write in steps that
 * can stop halfway.
 */
export function passwordAccounts(env: Env, origin: string) {
  // From Better Auth's callbacks to the after hooks. By request, so neither can
  // go to another request's player.
  const resetTokens = new WeakMap<Request, string>();
  const resetUserIds = new WeakMap<Request, string>();

  const emailAndPassword = {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    resetPasswordTokenExpiresIn: RESET_SECONDS,
    revokeSessionsOnPasswordReset: true,
    // Better Auth logs a failed send and answers with success, so the after
    // hook sends the email.
    async sendResetPassword({ token }, request) {
      if (request !== undefined) {
        resetTokens.set(request, token);
      }
    },
    async onPasswordReset({ user }, request) {
      await finishReset(env.DB, user.id, user.email);
      if (request !== undefined) {
        resetUserIds.set(request, user.id);
      }
    },
  } satisfies BetterAuthOptions["emailAndPassword"];

  async function sendConfirmation(
    ctx: HookContext,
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

  async function countGuess(ctx: HookContext, email: string): Promise<void> {
    if (!(await reserveGuess(env.DB, email, clientIp(ctx), new Date()))) {
      throw APIError.from("TOO_MANY_REQUESTS", {
        code: "TOO_MANY_GUESSES",
        message: "Too many wrong passwords. Try again later.",
      });
    }
  }

  const plugin = {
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
          await countGuess(ctx, user.email);
          const credential =
            await ctx.context.internalAdapter.findCredentialAccount(user.id);
          const hash = credential?.password;
          if (
            !hash ||
            !(await ctx.context.password.verify({ hash, password }))
          ) {
            throw APIError.from("BAD_REQUEST", {
              code: "INVALID_PASSWORD",
              message: "Invalid password",
            });
          }
          await forgetGuesses(env.DB, user.email, clientIp(ctx));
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
            throw APIError.from("BAD_REQUEST", {
              code: "INVALID_TOKEN",
              message: "Invalid token",
            });
          }
          return ctx.json({ status: true });
        },
      ),
    },
    hooks: {
      before: [
        {
          matcher: ({ path }) => path === SIGN_IN_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const body = parseBody(signInBodySchema, ctx.body);
            await countGuess(ctx, body.email);
            return { context: { body } };
          }),
        },
        {
          matcher: ({ path }) => path === REQUEST_RESET_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const body = parseBody(requestResetBodySchema, ctx.body);
            await reserve(env.DB, body.email, clientIp(ctx));
            return { context: { body } };
          }),
        },
        {
          matcher: ({ path }) => path === CHANGE_PASSWORD_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const { user } = await requireAccount(ctx);
            await countGuess(ctx, user.email);
            return { context: { body: { revokeOtherSessions: true } } };
          }),
        },
      ],
      after: [
        {
          matcher: ({ path }) =>
            path === SIGN_IN_PATH || path === CHANGE_PASSWORD_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const { newSession, returned } = ctx.context;
            if (isAPIError(returned) || !newSession) {
              return;
            }
            const { id, email } = newSession.user;
            await forgetGuesses(env.DB, email, clientIp(ctx));
            if (ctx.path === CHANGE_PASSWORD_PATH) {
              tellTables((table) => table.recheckSessions(id));
            }
          }),
        },
        {
          matcher: ({ path }) => path === REQUEST_RESET_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            if (isAPIError(ctx.context.returned)) {
              return;
            }
            const { email } = parseBody(requestResetBodySchema, ctx.body);
            const token = ctx.request && resetTokens.get(ctx.request);
            await deliver(
              env.EMAIL,
              email,
              token === undefined
                ? { kind: "noAccount" }
                : {
                    kind: "resetPassword",
                    link: pageLink(origin, { reset: token, email }),
                  },
            );
          }),
        },
        {
          // Signed in here at once, so guesses at the new password can't keep
          // the owner out.
          matcher: ({ path }) => path === RESET_PATH,
          handler: createAuthMiddleware(async (ctx) => {
            const userId = ctx.request && resetUserIds.get(ctx.request);
            if (isAPIError(ctx.context.returned) || userId === undefined) {
              return;
            }
            const { internalAdapter } = ctx.context;
            const user = await internalAdapter.findUserById(userId);
            if (user === null) {
              throw new Error(
                "A player's password was reset, but they're gone",
              );
            }
            const session = await internalAdapter.createSession(userId);
            await setSessionCookie(ctx, { session, user });
            tellTables((table) => table.recheckSessions(userId));
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;

  return { emailAndPassword, plugin };
}

/**
 * A link to the page, with its token after the #, which a browser never sends,
 * so it stays out of request logs. The origin is the request's own, and only
 * our hostnames reach the Worker.
 */
function pageLink(
  origin: string,
  params: Readonly<Record<string, string>>,
): string {
  return `${origin}/#${new URLSearchParams(params).toString()}`;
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
  const [updated] = await refuseTakenEmail(
    db.batch([
      db
        .prepare(
          `UPDATE "user" SET "email" = ?2, "updatedAt" = ?3
           WHERE "id" = ?1 AND "emailVerified" = 0
             AND EXISTS (SELECT 1 FROM "account"
                         WHERE "userId" = ?1 AND "password" = ?4)`,
        )
        .bind(userId, email, new Date().toISOString(), passwordHash),
      db.prepare(`DELETE FROM "verification" WHERE "value" = ?1`).bind(userId),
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
  const { meta } = await confirmStatement(db, userId, email).run();
  return meta.changes === 1;
}

/**
 * A reset link proves the inbox, so it confirms the email too. The email's
 * other links end with it, and so do guesses at the old password.
 */
async function finishReset(
  db: D1Database,
  userId: string,
  email: string,
): Promise<void> {
  await db.batch([
    confirmStatement(db, userId, email),
    db.prepare(`DELETE FROM "verification" WHERE "value" = ?1`).bind(userId),
    db.prepare("DELETE FROM password_guesses WHERE email = ?1").bind(email),
  ]);
}

function confirmStatement(
  db: D1Database,
  userId: string,
  email: string,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE "user" SET "emailVerified" = 1, "updatedAt" = ?3
       WHERE "id" = ?1 AND "email" = ?2`,
    )
    .bind(userId, email, new Date().toISOString());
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

function clientIp(ctx: HookContext): string {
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
async function requireSession(ctx: HookContext): Promise<Session> {
  const session = await getAuthoritativeSessionFromCtx(ctx);
  if (session === null) {
    throw APIError.from("UNAUTHORIZED", {
      code: "UNAUTHORIZED",
      message: "Unauthorized",
    });
  }
  return session;
}

async function requireAccount(ctx: HookContext): Promise<Session> {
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
async function requireUnconfirmed(ctx: HookContext): Promise<Session> {
  const session = await requireAccount(ctx);
  if (session.user.emailVerified) {
    throw alreadyConfirmed();
  }
  return session;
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
