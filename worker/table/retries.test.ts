import { expect, test } from "vitest";

import { RETRY_MS, spreadRetryDelay } from "./retries.ts";

test("a spread retry never waits less than RETRY_MS", () => {
  expect(spreadRetryDelay(() => 0)).toBe(RETRY_MS);
});

test("a spread retry waits longer by a random part of RETRY_MS", () => {
  expect(spreadRetryDelay(() => 0.5)).toBe(1.5 * RETRY_MS);
});
