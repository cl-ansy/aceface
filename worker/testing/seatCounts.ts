import { expect } from "vitest";

import { interceptQuery } from "./queries.ts";
import { waitFor } from "./waitFor.ts";

const POLL_MS = 5;

/** The write of a table's seat count. */
export const SEAT_COUNT_WRITE = /SET seats_taken/;

/** Keeps the next seat count from Postgres until it's released. Each side polls, since workerd won't have the test and a table wait on one promise. */
export function holdSeatCount(): {
  readonly held: () => Promise<void>;
  /** Lets it go, and waits until Postgres has it. */
  readonly release: () => Promise<void>;
} {
  let step: "waiting" | "held" | "released" | "landed" = "waiting";
  const reached = (wanted: typeof step) =>
    waitFor(() => {
      expect(step).toBe(wanted);
    });
  interceptQuery(SEAT_COUNT_WRITE, async (write) => {
    step = "held";
    while (step === "held") {
      await new Promise((resolve) => {
        setTimeout(resolve, POLL_MS);
      });
    }
    const result = await write();
    step = "landed";
    return result;
  });
  return {
    held: () => reached("held"),
    release: () => {
      step = "released";
      return reached("landed");
    },
  };
}
