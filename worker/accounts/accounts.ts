import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import { z } from "zod";

import {
  AUTH_PATHS,
  LINK_EMAIL_PARAM,
  LINK_PLAYER_PARAM,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "../../apiContract.ts";
import type { AccountBodies, OwnAccountErrorCode } from "../../apiContract.ts";
import { ipFrom } from "../clientIp.ts";
import { openWallet } from "../money.ts";
import type { Queryable } from "../postgres.ts";
import {
  findLink,
  finishLink,
  isEmailTaken,
  keepSession,
  replacePassword,
  storeLink,
} from "./accountWrites.ts";
import type { AccountLink } from "./accountWrites.ts";
import { sendEmail } from "./email.ts";
import type { EmailContent } from "./email.ts";
import { reserveEmail } from "./emailLimits.ts";
import { forgetGuesses, reserveGuess } from "./passwordGuesses.ts";
import { tellLobbies, tellTables } from "../table/tellTables.ts";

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

const LINK_TOKEN_LENGTH = 32;
/** The longest address SMTP can carry. */
const MAX_EMAIL_LENGTH = 254;
const LOCAL_HOSTNAMES: ReadonlySet<string> = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
]);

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

type EndpointContext = Parameters<
  Parameters<typeof createAuthMiddleware>[0]
>[0];
type Session = NonNullable<EndpointContext["context"]["session"]>;

/**
 * Accounts with an email and a password, which a guest's becomes once they set
 * a password from a link sent to the email. The routes are ours, and three of
 * them take the place of Better Auth's by having its names, since it writes in
 * steps that a request in between can undo. Hashing, sessions and cookies are
 * still its own.
 */
export function passwordAccounts(
  sender: SendEmail,
  db: Queryable,
  origin: string,
) {
  async function sendLink(
    ctx: EndpointContext,
    kind: "save" | "reset" | "emailInUse",
    link: AccountLink,
  ): Promise<void> {
    await reserve(db, link.email, clientIp(ctx));
    const token = generateRandomString(LINK_TOKEN_LENGTH);
    await storeLink(db, link, token);
    await deliver(sender, link.email, {
      kind,
      link: pageLink(origin, link, token),
    });
  }

  async function countGuess(
    ctx: EndpointContext,
    email: string,
  ): Promise<void> {
    if (!(await reserveGuess(db, email, clientIp(ctx), new Date()))) {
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
            await reserve(db, email, clientIp(ctx));
            await deliver(sender, email, { kind: "noAccount" });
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
          const link = await findLink(db, token);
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
          if (link.purpose === "save") {
            // A save locks the wallet first. With none to lock, it could
            // deadlock with whatever opens one meanwhile.
            await openWallet(db, userId);
          }
          // Made before the write, which keeps it, so nothing is left to fail
          // once that's done.
          const session = await internalAdapter.createSession(userId);
          let isDone = false;
          try {
            isDone = await refuseTakenEmail(
              finishLink(db, link, token, hash, session.token),
            );
          } finally {
            if (!isDone) {
              await internalAdapter.deleteSession(session.token);
            }
          }
          if (!isDone) {
            throw invalidToken();
          }
          recheckSessions(userId);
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
          await forgetGuesses(db, email, clientIp(ctx));
          const session = await internalAdapter.createSession(user.id);
          if (!(await keepSession(db, session.token, hash))) {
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
          await forgetGuesses(db, user.email, clientIp(ctx));
          const hash = await passwords.hash(newPassword);
          const session = await internalAdapter.createSession(user.id);
          if (
            !(await replacePassword(
              db,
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
          recheckSessions(user.id);
          await setSessionCookie(ctx, { session, user });
          return ctx.json({ status: true });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}

/** Closes the player's sockets everywhere, for the sessions that have just ended. */
export function recheckSessions(userId: string): void {
  tellTables(userId, (table) => table.recheckSessions(userId));
  tellLobbies(userId, (lobby) => lobby.recheckSessions(userId));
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

async function refuseTakenEmail<Result>(
  write: Promise<Result>,
): Promise<Result> {
  try {
    return await write;
  } catch (error) {
    if (isEmailTaken(error)) {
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

/**
 * From the database, since the cookie can outlive a sign-out. Better Auth's own
 * helper would turn a database error into no session. The context keeps the session,
 * or Better Auth's /update-user would read it again through that helper.
 */
async function requireSession(ctx: EndpointContext): Promise<Session> {
  const { authCookies, internalAdapter, secret } = ctx.context;
  const token = await ctx.getSignedCookie(
    authCookies.sessionToken.name,
    secret,
  );
  const session = token ? await internalAdapter.findSession(token) : null;
  if (session === null || session.session.expiresAt < new Date()) {
    throw accountError("UNAUTHORIZED", {
      code: "UNAUTHORIZED",
      message: "Unauthorized",
    });
  }
  ctx.context.session = session;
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
  db: Queryable,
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
