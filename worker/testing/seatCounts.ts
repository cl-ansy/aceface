import { env } from "cloudflare:workers";
import { expect, vi } from "vitest";

const POLL_MS = 5;

const prepare = env.DB.prepare.bind(env.DB);

/** Puts something in the way of the next write of a table's seat count to D1. It's handed the write to make, or not. `vi.restoreAllMocks` ends it. */
export function interceptSeatCount(
  intercept: (write: () => Promise<D1Result>) => Promise<D1Result>,
): void {
  let isFound = false;
  vi.spyOn(env.DB, "prepare").mockImplementation((text) => {
    const statement = prepare(text);
    if (isFound || !text.includes("SET seats_taken")) {
      return statement;
    }
    isFound = true;
    const bind = statement.bind.bind(statement);
    vi.spyOn(statement, "bind").mockImplementation((...values) => {
      const bound = bind(...values);
      const run = bound.run.bind(bound);
      vi.spyOn(bound, "run").mockImplementation(() => intercept(run));
      return bound;
    });
    return statement;
  });
}

/** Keeps the next seat count from D1 until it's released. Each side polls, since workerd won't have the test and a table wait on one promise. */
export function holdSeatCount(): {
  readonly held: () => Promise<void>;
  /** Lets it go, and waits until D1 has it. */
  readonly release: () => Promise<void>;
} {
  let step: "waiting" | "held" | "released" | "landed" = "waiting";
  const reached = (wanted: typeof step) =>
    vi.waitFor(() => {
      expect(step).toBe(wanted);
    });
  interceptSeatCount(async (write) => {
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
