const REQUEST_TIMEOUT_MS = 10_000;

/** The response's status, or null when there was none. */
export async function requestStatus(
  path: string,
  init: RequestInit,
): Promise<number | null> {
  try {
    const response = await fetch(path, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return response.status;
  } catch {
    return null;
  }
}

export function isOk(status: number | null): boolean {
  return status !== null && status >= 200 && status < 300;
}
