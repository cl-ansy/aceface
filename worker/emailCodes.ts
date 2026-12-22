import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
  getIP,
  isAPIError,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { makeSignature } from "better-auth/crypto";
import { emailOTP } from "better-auth/plugins";
import { z } from "zod";

import { CODE_MINUTES, sendEmail } from "./email.ts";
import type { EmailContent } from "./email.ts";
import { reserveEmail } from "./emailLimits.ts";
import { BAD_REQUEST } from "./status.ts";

const REQUEST_SIGN_IN_PATH = "/email-otp/send-verification-otp";
const SIGN_IN_PATH = "/sign-in/email-otp";
const REQUEST_ADD_EMAIL_PATH = "/email-otp/request-email-change";
const ADD_EMAIL_PATH = "/email-otp/change-email";

/**
 * Every path that can send an email, and the one where a stranger's wrong
 * guesses use up a player's code.
 */
export const TURNSTILE_EMAIL_PATHS = [
  REQUEST_SIGN_IN_PATH,
  REQUEST_ADD_EMAIL_PATH,
  SIGN_IN_PATH,
];

export const EMAIL_CODE_PATHS = [...TURNSTILE_EMAIL_PATHS, ADD_EMAIL_PATH];

/** The plugin's other paths, which nothing here uses. */
export const UNUSED_EMAIL_PATHS = [
  "/email-otp/check-verification-otp",
  "/email-otp/verify-email",
  "/email-otp/request-password-reset",
  "/email-otp/reset-password",
  "/forget-password/email-otp",
];

const CODE_LENGTH = 6;
export const CODE_ATTEMPTS = 3;
/** The longest address SMTP can carry. */
const MAX_EMAIL_LENGTH = 254;
const UNKNOWN_IP = "unknown";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(MAX_EMAIL_LENGTH));

const signInBodySchema = z.object({ email: emailSchema });
const addEmailBodySchema = z.object({ newEmail: emailSchema });
const signInTypeSchema = z.object({ type: z.literal("sign-in") });

/** Better Auth's name for each way a code can fail. */
const CODE_FAILURES: ReadonlySet<unknown> = new Set([
  "INVALID_OTP",
  "OTP_EXPIRED",
  "TOO_MANY_ATTEMPTS",
]);

/** From the plugin and from D1. */
const EMAIL_IN_USE_MESSAGES = [
  "Email already in use",
  "UNIQUE constraint failed: user.email",
];

/**
 * Better Auth's email code plugin, and one of ours around it. On its own the
 * plugin answers a failed send with success, limits emails in each isolate's
 * memory, and tells anyone who asks which addresses have accounts.
 */
export function emailCodes(env: Env) {
  // The plugin makes a code, and the after hook sends it. By request, so a
  // code can never go out with another request's email.
  const codes = new WeakMap<Request, string>();

  const plugin = emailOTP({
    otpLength: CODE_LENGTH,
    expiresIn: CODE_MINUTES * 60,
    allowedAttempts: CODE_ATTEMPTS,
    // A new player starts as a guest, and signing in with a new email would
    // leave that guest's wallet behind.
    disableSignUp: true,
    changeEmail: { enabled: true },
    // Six digits under a plain hash fall to a million guesses.
    storeOTP: { hash: (code) => makeSignature(code, env.BETTER_AUTH_SECRET) },
    async sendVerificationOTP({ otp }, ctx) {
      if (ctx?.request !== undefined) {
        codes.set(ctx.request, otp);
      }
    },
  });

  return [
    {
      ...plugin,
      endpoints: {
        ...plugin.endpoints,
        changeEmailEmailOTP: withEmailInUse(
          plugin.endpoints.changeEmailEmailOTP,
        ),
      },
    },
    {
      id: "email-codes",
      hooks: {
        before: [
          {
            matcher: ({ path }) => path === REQUEST_SIGN_IN_PATH,
            handler: createAuthMiddleware(async (ctx) => {
              if (!signInTypeSchema.safeParse(ctx.body).success) {
                throw APIError.from("BAD_REQUEST", {
                  code: "INVALID_TYPE",
                  message: "The type has to be sign-in",
                });
              }
              const body = parseBody(signInBodySchema, ctx.body);
              await reserve(env.DB, body.email, clientIp(ctx));
              return { context: { body } };
            }),
          },
          {
            matcher: ({ path }) => path === SIGN_IN_PATH,
            handler: createAuthMiddleware(async (ctx) => ({
              context: { body: parseBody(signInBodySchema, ctx.body) },
            })),
          },
          {
            matcher: ({ path }) => path === REQUEST_ADD_EMAIL_PATH,
            handler: createAuthMiddleware(async (ctx) => {
              requireGuest(await getAuthoritativeSessionFromCtx(ctx));
              const body = parseBody(addEmailBodySchema, ctx.body);
              await reserve(env.DB, body.newEmail, clientIp(ctx));
              return { context: { body } };
            }),
          },
          {
            matcher: ({ path }) => path === ADD_EMAIL_PATH,
            handler: createAuthMiddleware(async (ctx) => {
              requireGuest(await getAuthoritativeSessionFromCtx(ctx));
              return {
                context: { body: parseBody(addEmailBodySchema, ctx.body) },
              };
            }),
          },
        ],
        after: [
          {
            matcher: ({ path }) => path === REQUEST_SIGN_IN_PATH,
            handler: createAuthMiddleware(async (ctx) => {
              if (isAPIError(ctx.context.returned)) {
                return;
              }
              const code = ctx.request && codes.get(ctx.request);
              await deliver(
                env.EMAIL,
                parseBody(signInBodySchema, ctx.body).email,
                code === undefined
                  ? { kind: "noAccount" }
                  : { kind: "signInCode", code },
              );
            }),
          },
          {
            matcher: ({ path }) => path === REQUEST_ADD_EMAIL_PATH,
            handler: createAuthMiddleware(async (ctx) => {
              if (isAPIError(ctx.context.returned)) {
                return;
              }
              const code = ctx.request && codes.get(ctx.request);
              await deliver(
                env.EMAIL,
                parseBody(addEmailBodySchema, ctx.body).newEmail,
                code === undefined
                  ? { kind: "alreadyHasAccount" }
                  : { kind: "addEmailCode", code },
              );
            }),
          },
          {
            matcher: ({ path }) =>
              path === SIGN_IN_PATH || path === ADD_EMAIL_PATH,
            handler: createAuthMiddleware(async (ctx) => {
              const { returned } = ctx.context;
              if (
                !isAPIError(returned) ||
                !CODE_FAILURES.has(returned.body?.code)
              ) {
                return undefined;
              }
              // An address with no account never has a code to expire or run out
              // of guesses, so telling these apart would tell who has one. A
              // thrown error would keep the first one's status.
              return Response.json(
                {
                  code: "INVALID_OTP",
                  message: "That code is wrong or has expired",
                },
                { status: BAD_REQUEST },
              );
            }),
          },
          {
            matcher: ({ path }) => path === ADD_EMAIL_PATH,
            handler: createAuthMiddleware(async (ctx) => {
              const { newSession } = ctx.context;
              if (isAPIError(ctx.context.returned) || !newSession) {
                return;
              }
              // The plugin's cookies still say the player is a guest, and the
              // session is read from them for the next few minutes.
              ctx.context.responseHeaders?.delete("set-cookie");
              const user = { ...newSession.user, isAnonymous: false };
              await setSessionCookie(ctx, {
                session: newSession.session,
                user,
              });
            }),
          },
        ],
      },
    } satisfies BetterAuthPlugin,
  ];
}

/**
 * One answer for an email someone else added first, whether the plugin's own
 * check finds it or the database's unique index does. Both come after a right
 * code, so only the inbox's owner sees it.
 */
function withEmailInUse<Endpoint extends (ctx: never) => Promise<object>>(
  endpoint: Endpoint,
): Endpoint {
  return new Proxy(endpoint, {
    async apply(target, _self, [ctx]: [never]) {
      try {
        return await target(ctx);
      } catch (error) {
        if (
          error instanceof Error &&
          EMAIL_IN_USE_MESSAGES.some((text) => error.message.includes(text))
        ) {
          throw APIError.from("CONFLICT", {
            code: "EMAIL_IN_USE",
            message: "Another account already has this email",
          });
        }
        throw error;
      }
    },
  });
}

type HookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

function clientIp(ctx: HookContext): string {
  return getIP(ctx.headers ?? new Headers(), ctx.context.options) ?? UNKNOWN_IP;
}

function parseBody<Body>(schema: z.ZodType<Body>, value: unknown): Body {
  const body = schema.safeParse(value);
  if (!body.success) {
    throw APIError.from("BAD_REQUEST", {
      code: "INVALID_EMAIL",
      message: "Invalid email",
    });
  }
  return body.data;
}

/**
 * Only a guest can add an email. Changing one that's set needs a code from the
 * old address first, or a stolen session could take the account for good.
 */
function requireGuest(
  session: Awaited<ReturnType<typeof getAuthoritativeSessionFromCtx>>,
): void {
  if (session === null) {
    throw APIError.from("UNAUTHORIZED", {
      code: "UNAUTHORIZED",
      message: "Unauthorized",
    });
  }
  if (session.user.isAnonymous !== true) {
    throw APIError.from("FORBIDDEN", {
      code: "EMAIL_ALREADY_SET",
      message: "This account already has an email",
    });
  }
}

/** Runs before the plugin, so a refused request leaves the last code working. */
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
