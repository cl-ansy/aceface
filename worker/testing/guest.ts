import { env, exports } from "cloudflare:workers";
import { vi } from "vitest";

export const ORIGIN = "https://gambaly.com";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Answers Turnstile's siteverify, the one request the Worker sends out. */
export function stubTurnstile(success: boolean) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const { url } = new Request(input);
    if (url !== SITEVERIFY_URL) {
      throw new Error(`Unexpected request to ${url}`);
    }
    return Response.json({ success });
  });
}

let signInCount = 0;

/** Sign-ins are limited per address, so each comes from its own. */
export function signInAsGuest(
  headers: Record<string, string> = { "x-captcha-response": "token" },
): Promise<Response> {
  signInCount += 1;
  return exports.default.fetch(`${ORIGIN}/api/auth/sign-in/anonymous`, {
    method: "POST",
    headers: {
      origin: ORIGIN,
      "cf-connecting-ip": `203.0.113.${signInCount}`,
      ...headers,
    },
  });
}

export type Guest = { readonly id: string; readonly cookie: string };

/** Signs a new guest in. Turnstile has to be stubbed. */
export async function createGuest(): Promise<Guest> {
  const response = await signInAsGuest();
  const cookie = cookiesFrom(response);
  const { user } = await response.json<{ user: { id: string } }>();
  return { id: user.id, cookie };
}

/** Makes the guest a saved player, without the email and the password hashing. */
export async function saveGuest({ id }: Guest, email: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE "user" SET "email" = ?2, "emailVerified" = 1, "isAnonymous" = 0
     WHERE "id" = ?1`,
  )
    .bind(id, email)
    .run();
}

let updateCount = 0;

/** Name changes are limited per address, so each comes from its own unless it's given one. */
export function updateUser(
  { cookie }: Guest,
  body: unknown,
  ip?: string,
): Promise<Response> {
  updateCount += 1;
  return exports.default.fetch(`${ORIGIN}/api/auth/update-user`, {
    method: "POST",
    headers: {
      cookie,
      origin: ORIGIN,
      "content-type": "application/json",
      "cf-connecting-ip": ip ?? `198.51.100.${updateCount}`,
    },
    body: JSON.stringify(body),
  });
}

export function cookiesFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}
