import { env } from "cloudflare:workers";
import { vi } from "vitest";

/**
 * Runs something in full right before the first statement whose SQL matches, or
 * the batch it's in, so a test can force the order of two requests. It runs in
 * the request it holds up, since workerd can hang one that waits for a promise
 * another request resolves. `vi.restoreAllMocks` ends it.
 */
export function runBeforeWrite(sql: RegExp, run: () => Promise<void>): void {
  const prepare = env.DB.prepare.bind(env.DB);
  const batch = env.DB.batch.bind(env.DB);
  let held: D1PreparedStatement | undefined;
  let isFound = false;

  vi.spyOn(env.DB, "prepare").mockImplementation((text) => {
    const statement = prepare(text);
    if (isFound || !sql.test(text)) {
      return statement;
    }
    isFound = true;
    const bind = statement.bind.bind(statement);
    vi.spyOn(statement, "bind").mockImplementation((...values) => {
      const bound = bind(...values);
      const all = bound.all.bind(bound);
      vi.spyOn(bound, "all").mockImplementation(async () => {
        await run();
        return all();
      });
      held = bound;
      return bound;
    });
    return statement;
  });
  vi.spyOn(env.DB, "batch").mockImplementation(async (statements) => {
    if (held !== undefined && statements.includes(held)) {
      await run();
    }
    return batch(statements);
  });
}
