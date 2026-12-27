import { getMigrations } from "better-auth/db/migration";
import { env, exports } from "cloudflare:workers";
import { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createAuth } from "./auth.ts";
import {
  cookiesFrom,
  createGuest,
  ORIGIN,
  saveGuest,
  signInAsGuest,
  stubTurnstile,
} from "../testing/guest.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

async function userCount(): Promise<number | null> {
  return env.DB.prepare(`SELECT count(*) AS n FROM "user"`).first<number>("n");
}

function sessionTokenCookie(response: Response): string {
  return (
    response.headers
      .getSetCookie()
      .find((cookie) => cookie.includes("session_token=")) ?? ""
  );
}

describe("guest sign-in", () => {
  test("creates an anonymous user", async () => {
    stubTurnstile(true);

    const response = await signInAsGuest();

    const { user } = await response.json<{ user: { id: string } }>();
    const row = await env.DB.prepare(
      `SELECT "isAnonymous" FROM "user" WHERE "id" = ?`,
    )
      .bind(user.id)
      .first();
    expect(row).toEqual({ isAnonymous: 1 });
  });

  test("sets a session cookie that finds the user", async () => {
    stubTurnstile(true);

    const response = await signInAsGuest();

    const { user } = await response.json<{ user: { id: string } }>();
    const session = await createAuth(env, ORIGIN, env.DB).api.getSession({
      headers: { cookie: cookiesFrom(response) },
    });
    expect(session?.user.id).toBe(user.id);
  });

  test("sends Turnstile the token with the secret key", async () => {
    const siteverify = stubTurnstile(true);

    await signInAsGuest({ "x-captcha-response": "the-token" });

    const body: unknown = JSON.parse(
      String(siteverify.mock.calls[0]?.[1]?.body),
    );
    expect(body).toMatchObject({
      response: "the-token",
      secret: env.TURNSTILE_SECRET_KEY,
    });
  });

  test("is refused when Turnstile refuses the token", async () => {
    stubTurnstile(false);
    const usersBefore = await userCount();

    const response = await signInAsGuest();

    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await userCount()).toBe(usersBefore);
  });

  test("is refused without a token", async () => {
    const siteverify = stubTurnstile(true);

    const response = await signInAsGuest({});

    expect(response.status).toBe(400);
    expect(siteverify).not.toHaveBeenCalled();
  });

  test("a trailing slash doesn't get past Turnstile", async () => {
    stubTurnstile(true);
    const usersBefore = await userCount();

    await exports.default.fetch(`${ORIGIN}/api/auth/sign-in/anonymous/`, {
      method: "POST",
      headers: { origin: ORIGIN },
    });

    expect(await userCount()).toBe(usersBefore);
  });

  test("is refused from another origin", async () => {
    stubTurnstile(true);

    const response = await signInAsGuest({
      "x-captcha-response": "token",
      cookie: "any=cookie",
      origin: "https://example.com",
    });

    expect(response.status).toBe(403);
  });
});

async function savedPlayer() {
  const guest = await createGuest();
  await saveGuest(guest, "live@example.com");
  // Without the cached session, which still says they're a guest.
  const cookie = guest.cookie
    .split("; ")
    .filter((part) => part.includes("session_token="))
    .join("; ");
  return { ...guest, cookie };
}

describe("a guest sign-in over a live session", () => {
  test.each([
    ["a guest's", createGuest],
    ["a saved player's", savedPlayer],
  ])("is refused when it's %s", async (_name, createPlayer) => {
    stubTurnstile(true);
    const { cookie } = await createPlayer();
    const usersBefore = await userCount();

    const response = await signInAsGuest({
      "x-captcha-response": "token",
      cookie,
    });

    expect({
      status: response.status,
      cookies: response.headers.getSetCookie(),
      users: await userCount(),
    }).toEqual({ status: 409, cookies: [], users: usersBefore });
  });
});

describe("a guest's session", () => {
  const YEAR_SECONDS = 365 * 24 * 60 * 60;
  const DAY_MS = 24 * 60 * 60 * 1000;

  test("lasts a year", async () => {
    stubTurnstile(true);

    const response = await signInAsGuest();

    expect(sessionTokenCookie(response)).toContain(`Max-Age=${YEAR_SECONDS}`);
  });

  test("is renewed for a year when they come back", async () => {
    stubTurnstile(true);
    const signIn = await signInAsGuest();
    const { user } = await signIn.json<{ user: { id: string } }>();
    const nearlyOver = new Date(Date.now() + 2 * DAY_MS).toISOString();
    await env.DB.prepare(
      `UPDATE "session" SET "expiresAt" = ?1 WHERE "userId" = ?2`,
    )
      .bind(nearlyOver, user.id)
      .run();

    const response = await exports.default.fetch(`${ORIGIN}/api/me`, {
      headers: { cookie: sessionTokenCookie(signIn).split(";")[0] ?? "" },
    });

    const expiresAt = await env.DB.prepare(
      `SELECT "expiresAt" FROM "session" WHERE "userId" = ?1`,
    )
      .bind(user.id)
      .first<string>("expiresAt");
    expect(sessionTokenCookie(response)).toContain(`Max-Age=${YEAR_SECONDS}`);
    expect(Date.parse(expiresAt ?? "")).toBeGreaterThan(
      Date.now() + 364 * DAY_MS,
    );
  });
});

test("auth won't start without a secret", () => {
  const unsafeEnv = { ...env, BETTER_AUTH_SECRET: "" };

  expect(() => createAuth(unsafeEnv, ORIGIN, env.DB)).toThrow(
    "BETTER_AUTH_SECRET",
  );
});

test("a trailing slash doesn't reach a player's name", async () => {
  stubTurnstile(true);
  const cookie = cookiesFrom(await signInAsGuest());

  const response = await exports.default.fetch(
    `${ORIGIN}/api/auth/update-user/`,
    {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ name: "Ada" }),
    },
  );

  expect(response.status).toBe(404);
});

test("a guest can't delete their account", async () => {
  stubTurnstile(true);
  const cookie = cookiesFrom(await signInAsGuest());

  const response = await exports.default.fetch(
    `${ORIGIN}/api/auth/delete-anonymous-user`,
    { method: "POST", headers: { cookie, origin: ORIGIN } },
  );

  expect(response.status).toBe(404);
});

function signOut(cookie: string, origin?: string): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/auth/sign-out`, {
    method: "POST",
    headers: { cookie, ...(origin === undefined ? null : { origin }) },
  });
}

describe("a sign-out", () => {
  test("clears the session's cookie for the app", async () => {
    stubTurnstile(true);
    const cookie = cookiesFrom(await signInAsGuest());

    const response = await signOut(cookie, ORIGIN);

    expect(sessionTokenCookie(response)).toContain("Max-Age=0");
  });

  test.each([
    ["another origin", "https://example.com"],
    ["no origin", undefined],
  ])("from %s is refused, cookie or not", async (_name, origin) => {
    stubTurnstile(true);
    const cookie = cookiesFrom(await signInAsGuest());

    const responses = [
      await signOut(cookie, origin),
      await signOut("", origin),
    ];

    expect(
      responses.map(({ status, headers }) => ({
        status,
        cookies: headers.getSetCookie(),
      })),
    ).toEqual([
      { status: 403, cookies: [] },
      { status: 403, cookies: [] },
    ]);
  });
});

describe("on Postgres", () => {
  let pool: Pool;

  beforeEach(() => {
    const opened = new Pool({
      connectionString: env.POSTGRES.connectionString,
    });
    // On Workers, pg emits an error whenever a client ends, and one with no listener is thrown.
    opened.on("error", (error) => {
      if (!opened.ending) {
        throw error;
      }
    });
    pool = opened;
  });

  afterEach(() => pool.end());

  test("the migrations hold everything Better Auth writes", async () => {
    const { toBeAdded, toBeCreated } = await getMigrations(
      createAuth(env, ORIGIN, pool).options,
    );

    expect({ toBeAdded, toBeCreated }).toEqual({
      toBeAdded: [],
      toBeCreated: [],
    });
  });

  test("a guest signs in", async () => {
    stubTurnstile(true);

    const response = await createAuth(env, ORIGIN, pool).handler(
      new Request(`${ORIGIN}/api/auth/sign-in/anonymous`, {
        method: "POST",
        headers: { origin: ORIGIN, "x-captcha-response": "token" },
      }),
    );

    const { user } = await response.json<{ user: { id: string } }>();
    const { rows } = await pool.query(
      `SELECT "isAnonymous",
         (SELECT count(*)::integer FROM "session"
          WHERE "userId" = "user"."id") AS sessions
       FROM "user" WHERE "id" = $1`,
      [user.id],
    );
    expect(rows).toEqual([{ isAnonymous: true, sessions: 1 }]);
  });
});
