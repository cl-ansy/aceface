import { getMigrations } from "better-auth/db/migration";
import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";

import { createAuth } from "./auth.ts";
import {
  cookiesFrom,
  ORIGIN,
  signInAsGuest,
  stubTurnstile,
} from "./testing/guest.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

async function userCount(): Promise<number | null> {
  return env.DB.prepare(`SELECT count(*) AS n FROM "user"`).first<number>("n");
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
    const session = await createAuth(env, ORIGIN).api.getSession({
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

test("a guest can't delete their account", async () => {
  stubTurnstile(true);
  const cookie = cookiesFrom(await signInAsGuest());

  const response = await exports.default.fetch(
    `${ORIGIN}/api/auth/delete-anonymous-user`,
    { method: "POST", headers: { cookie, origin: ORIGIN } },
  );

  expect(response.status).toBe(400);
});

test("the migrations hold everything Better Auth writes", async () => {
  const { toBeAdded, toBeCreated } = await getMigrations(
    createAuth(env, ORIGIN).options,
  );

  expect({ toBeAdded, toBeCreated }).toEqual({
    toBeAdded: [],
    toBeCreated: [],
  });
});
