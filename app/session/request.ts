import { refusalSchema } from "../../apiContract.ts";
import type { RouteError } from "../../apiContract.ts";

/** Carries Turnstile's token on the routes that need one. */
export const CAPTCHA_HEADER = "x-captcha-response";
const REQUEST_TIMEOUT_MS = 10_000;

/** The response, or null when there was none. */
export async function request(
  path: string,
  init: RequestInit,
): Promise<Response | null> {
  try {
    return await fetch(path, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return null;
  }
}

/** The response's status, or null when there was none. */
export async function requestStatus(
  path: string,
  init: RequestInit,
): Promise<number | null> {
  return (await request(path, init))?.status ?? null;
}

/** Why one of our own routes refused, or null when it doesn't say. */
export async function refusalIn(
  response: Response,
): Promise<RouteError | null> {
  try {
    return refusalSchema.parse(await response.json()).error;
  } catch {
    return null;
  }
}

export function isOk(status: number | null): boolean {
  return status !== null && status >= 200 && status < 300;
}

/** A phone types curly apostrophes, which the server refuses in a name. */
export function withPlainApostrophes(name: string): string {
  return name.replaceAll(/[‘’]/g, "'");
}
