export const RETRY_MS = 5000;
export const MAX_RETRY_MS = 300_000;

/** How long to wait for a try before the next, twice as long each time. */
export function retryDelay(attempts: number): number {
  return Math.min(RETRY_MS * 2 ** attempts, MAX_RETRY_MS);
}

/** From `RETRY_MS` up to twice that, so what failed together doesn't try again together. */
export function spreadRetryDelay(random = Math.random): number {
  return RETRY_MS * (1 + random());
}
