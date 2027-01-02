import { betterAuth } from "better-auth";
import { anonymous, captcha, username } from "better-auth/plugins";
import type { Pool } from "pg";

import {
  AUTH_BASE_PATH,
  AUTH_PATHS,
  MAX_USERNAME_LENGTH,
  MIN_USERNAME_LENGTH,
} from "../../apiContract.ts";
import {
  ACCOUNT_PATHS,
  passwordAccounts,
  TURNSTILE_ACCOUNT_PATHS,
} from "./accounts.ts";
import { IP_ADDRESS_OPTIONS } from "../clientIp.ts";
import {
  isUsernameAllowed,
  normalizeUsername,
  randomGuestName,
} from "./playerNames.ts";
import { tellLobbies, tellTables } from "../table/tellTables.ts";

const SESSION_CACHE_SECONDS = 5 * 60;
// A guest's cookie is the only key to their wallet. Browsers stop at 400 days.
const SESSION_SECONDS = 365 * 24 * 60 * 60;

/** Where a new session replaces the one in the request. */
export const SIGN_IN_ROUTES: ReadonlySet<string> = new Set(
  [AUTH_PATHS.guestSignIn, AUTH_PATHS.signIn].map(
    (path) => `POST ${AUTH_BASE_PATH}${path}`,
  ),
);

/**
 * All of Better Auth the Worker serves, by method and path. It has routes for
 * things a player can't do here, such as a sign-up, whose new user would leave
 * the guest's wallet behind.
 */
export const AUTH_ROUTES: ReadonlySet<string> = new Set(
  [AUTH_PATHS.guestSignIn, AUTH_PATHS.signOut, ...ACCOUNT_PATHS].map(
    (path) => `POST ${AUTH_BASE_PATH}${path}`,
  ),
);

/**
 * Starts Better Auth's setup at once, so call it only to use it. A request that
 * answers without awaiting the setup hangs the ones after it.
 */
export function createAuth(env: Env, origin: string, database: Pool) {
  // Without one, Better Auth signs cookies with a default anyone can read.
  if (!env.BETTER_AUTH_SECRET) {
    throw new Error("BETTER_AUTH_SECRET is not set");
  }
  return betterAuth({
    baseURL: origin,
    basePath: AUTH_BASE_PATH,
    secret: env.BETTER_AUTH_SECRET,
    database,
    session: {
      expiresIn: SESSION_SECONDS,
      cookieCache: { enabled: true, maxAge: SESSION_CACHE_SECONDS },
    },
    user: {
      additionalFields: {
        // Only the owner gives it, in Postgres.
        role: { type: "string", required: false, input: false },
        // Only an admin sets it, from /admin.
        banned: { type: "boolean", required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        update: {
          after: async ({ id }) => {
            tellTables(id, (table) => table.reportNames());
            tellLobbies(id, (lobby) => lobby.renamed());
          },
        },
      },
    },
    // Better Auth turns this on by NODE_ENV, which a Worker doesn't set. It
    // counts per isolate, so Turnstile is what holds back mass sign-ins.
    rateLimit: { enabled: true },
    advanced: {
      // It reads the schema three times over in every request, since each has
      // an auth of its own. A test checks the migrations instead.
      // Postgres has uuid columns for the ids.
      database: { validateSchema: false, generateId: "uuid" },
      ipAddress: IP_ADDRESS_OPTIONS,
      // Better Auth skips the check under test unless it's set.
      disableOriginCheck: false,
    },
    plugins: [
      // A wallet references its user, so a guest is never deleted.
      anonymous({
        disableDeleteAnonymousUser: true,
        generateName: randomGuestName,
      }),
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: env.TURNSTILE_SECRET_KEY,
        endpoints: [AUTH_PATHS.guestSignIn, ...TURNSTILE_ACCOUNT_PATHS],
      }),
      passwordAccounts(env.EMAIL, database, origin),
      // After ours, whose check on who's asking has to run before this one's on the name.
      username({
        // It could be anything, so a player could pass for another.
        displayUsername: false,
        minUsernameLength: MIN_USERNAME_LENGTH,
        maxUsernameLength: MAX_USERNAME_LENGTH,
        usernameNormalization: normalizeUsername,
        usernameValidator: isUsernameAllowed,
        validationOrder: { username: "post-normalization" },
      }),
    ],
  });
}
