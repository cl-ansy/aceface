import { expect } from "vitest";
import { z } from "zod";

import { waitFor } from "./waitFor.ts";

export type LogSpy = {
  readonly mock: { readonly calls: ReadonlyArray<ReadonlyArray<string>> };
};

const logLineSchema = z.record(z.string(), z.json());

/** What was logged, line by line. */
export function logged(
  log: LogSpy,
): ReadonlyArray<z.infer<typeof logLineSchema>> {
  return log.mock.calls.map(([line]) =>
    logLineSchema.parse(JSON.parse(line ?? "")),
  );
}

/** Waits until this much has failed, a batch aside, since its entries are tried again alone. */
export async function failures(log: LogSpy, count: number): Promise<void> {
  await waitFor(() => {
    expect(
      logged(log).filter((line) => line.log !== "outboxBatchFailed").length,
    ).toBeGreaterThanOrEqual(count);
  });
}
