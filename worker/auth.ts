import { betterAuth } from "better-auth";
import { anonymous, captcha } from "better-auth/plugins";

import {
  EMAIL_SENDING_PATHS,
  emailCodes,
  UNUSED_EMAIL_PATHS,
} from "./emailCodes.ts";

const SESSION_CACHE_SECONDS = 5 * 60;
// A guest's cookie is the only key to their wallet. Browsers stop at 400 days.
const SESSION_SECONDS = 365 * 24 * 60 * 60;

/**
 * Starts Better Auth's setup at once, so call it only to use it. A request that
 * answers without awaiting the setup hangs the ones after it.
 */
export function createAuth(env: Env, origin: string) {
  // Without one, Better Auth signs cookies with a default anyone can read.
  if (!env.BETTER_AUTH_SECRET) {
    throw new Error("BETTER_AUTH_SECRET is not set");
  }
  return betterAuth({
    baseURL: origin,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    // It takes a name of any length, and nothing lets a player set one yet.
    disabledPaths: ["/update-user", ...UNUSED_EMAIL_PATHS],
    session: {
      expiresIn: SESSION_SECONDS,
      cookieCache: { enabled: true, maxAge: SESSION_CACHE_SECONDS },
    },
    databaseHooks: {
      user: {
        update: {
          // In the same write as the email, so an account is never half a guest.
          before: async (user) =>
            user.emailVerified === true
              ? { data: { ...user, isAnonymous: false } }
              : undefined,
        },
      },
    },
    // Better Auth turns this on by NODE_ENV, which a Worker doesn't set. It
    // counts per isolate, so Turnstile is what holds back mass sign-ins.
    rateLimit: { enabled: true },
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      // Better Auth skips the check under test unless it's set.
      disableOriginCheck: false,
    },
    plugins: [
      // A wallet references its user, so a guest is never deleted.
      anonymous({ disableDeleteAnonymousUser: true }),
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: env.TURNSTILE_SECRET_KEY,
        endpoints: ["/sign-in/anonymous", ...EMAIL_SENDING_PATHS],
      }),
      ...emailCodes(env),
    ],
  });
}
