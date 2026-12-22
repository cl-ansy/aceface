import { betterAuth } from "better-auth";
import { anonymous, captcha } from "better-auth/plugins";

const SESSION_CACHE_SECONDS = 5 * 60;

export function createAuth(env: Env, origin: string) {
  return betterAuth({
    baseURL: origin,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: env.DB,
    session: {
      cookieCache: { enabled: true, maxAge: SESSION_CACHE_SECONDS },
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
        endpoints: ["/sign-in/anonymous"],
      }),
    ],
  });
}
