import { env } from "cloudflare:workers";
import { vi } from "vitest";

const STATEMENT_CALLS = ["first", "run", "all", "raw"] as const;

/** Watches the calls to D1 from here on, and counts those made before another spy's first call. */
export function watchRoundTrips(): {
  readonly before: (spy: {
    readonly mock: { readonly invocationCallOrder: ReadonlyArray<number> };
  }) => number;
} {
  const statements: unknown = Object.getPrototypeOf(env.DB.prepare("SELECT 1"));
  if (!isStatement(statements)) {
    throw new Error("D1's statements share no prototype");
  }
  const calls = [
    vi.spyOn(env.DB, "batch"),
    ...STATEMENT_CALLS.map((name) => vi.spyOn(statements, name)),
  ];
  return {
    before({ mock }) {
      const [first] = mock.invocationCallOrder;
      if (first === undefined) {
        throw new Error("The other spy was never called");
      }
      return calls
        .flatMap((call) => call.mock.invocationCallOrder)
        .filter((order) => order < first).length;
    },
  };
}

function isStatement(value: unknown): value is D1PreparedStatement {
  return typeof value === "object" && value !== null && "first" in value;
}
