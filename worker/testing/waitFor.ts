import { vi } from "vitest";

const POLL_MS = 5;

/** `vi.waitFor` that checks every 5 ms, where Vitest's own checks every 50. Each check moves a faked `Date` on by as much. */
export function waitFor<Result>(
  check: () => Result | Promise<Result>,
  options: { readonly timeout?: number } = {},
): Promise<Result> {
  return vi.waitFor(check, { ...options, interval: POLL_MS });
}
