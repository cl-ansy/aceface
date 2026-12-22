import { exports } from "cloudflare:workers";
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

export function cookiesFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}
