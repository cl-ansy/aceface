import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";

const ORIGIN = "https://gambaly.com";
const FAILURE = {
  kind: "noWebGL",
  message: "Error creating WebGL context.",
  stack: "at Canvas",
  reason: "tryANGLE (FEATURE_FAILURE_EGL_NO_CONFIG)",
};
// Twice the limit and one more, since the minute it counts can turn partway through.
const LOOP_REPORTS = 21;

afterEach(() => {
  vi.restoreAllMocks();
});

function report(
  body: string,
  { origin = ORIGIN, ip = "192.0.2.1" } = {},
): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/canvas-failures`, {
    method: "POST",
    headers: { origin, "user-agent": "Firefox", "cf-connecting-ip": ip },
    body,
  });
}

/** The status each report in a loop got. */
async function loopFrom(ip: string): Promise<Array<number>> {
  const responses = await Promise.all(
    Array.from({ length: LOOP_REPORTS }, () =>
      report(JSON.stringify(FAILURE), { ip }),
    ),
  );
  return responses.map(({ status }) => status);
}

test("a failure is logged with its browser, without a session", async () => {
  const log = vi.spyOn(console, "info").mockReturnValue();

  await report(JSON.stringify(FAILURE));

  expect(log).toHaveBeenCalledExactlyOnceWith(
    JSON.stringify({ log: "canvasFailed", ...FAILURE, userAgent: "Firefox" }),
  );
});

test.each([
  ["another origin", JSON.stringify(FAILURE), "https://example.com", 403],
  ["a body that isn't JSON", "no", ORIGIN, 400],
  ["an unknown kind", JSON.stringify({ ...FAILURE, kind: "x" }), ORIGIN, 400],
  ["a body past the limit", "x".repeat(33 * 1024), ORIGIN, 413],
])("%s is refused", async (_name, body, origin, status) => {
  const response = await report(body, { origin });

  expect(response.status).toBe(status);
});

describe("a loop from one IP", () => {
  test("is refused", async () => {
    vi.spyOn(console, "info").mockReturnValue();

    expect(await loopFrom("192.0.2.2")).toContain(429);
  });

  test("is logged only as far as it's let through", async () => {
    const log = vi.spyOn(console, "info").mockReturnValue();

    const statuses = await loopFrom("192.0.2.3");

    const accepted = statuses.filter((status) => status === 204);
    expect(accepted.length).toBeLessThan(LOOP_REPORTS);
    expect(log).toHaveBeenCalledTimes(accepted.length);
  });

  test("doesn't keep another out", async () => {
    vi.spyOn(console, "info").mockReturnValue();
    await loopFrom("192.0.2.4");

    const response = await report(JSON.stringify(FAILURE), { ip: "192.0.2.5" });

    expect(response.status).toBe(204);
  });
});
