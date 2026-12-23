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

export function isOk(status: number | null): boolean {
  return status !== null && status >= 200 && status < 300;
}
