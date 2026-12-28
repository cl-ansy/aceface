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

function loopFrom(ip: string): Promise<Array<Response>> {
  return Promise.all(
    Array.from({ length: LOOP_REPORTS }, () =>
      report(JSON.stringify(FAILURE), { ip }),
    ),
  );
}

test("a failure is logged with its browser, without a session", async () => {
  const log = vi.spyOn(console, "info").mockReturnValue();

  await report(JSON.stringify(FAILURE));

  expect(log).toHaveBeenCalledExactlyOnceWith(
    JSON.stringify({ log: "canvasFailed", ...FAILURE, userAgent: "Firefox" }),
  );
});

test.each([
  ["a body that isn't JSON", "no", 400, "invalidFailure"],
  [
    "an unknown kind",
    JSON.stringify({ ...FAILURE, kind: "x" }),
    400,
    "invalidFailure",
  ],
  ["a body past the limit", "x".repeat(33 * 1024), 413, "bodyTooLarge"],
])("%s is refused", async (_name, body, status, error) => {
  const response = await report(body);

  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
});

test("another origin is refused", async () => {
  const response = await report(JSON.stringify(FAILURE), {
    origin: "https://example.com",
  });

  expect(response.status).toBe(403);
});

describe("a loop from one IP", () => {
  test("is refused", async () => {
    vi.spyOn(console, "info").mockReturnValue();

    const responses = await loopFrom("192.0.2.2");

    const refused = responses.find(({ status }) => status === 429);
    expect(await refused?.json()).toEqual({ error: "tooManyRequests" });
  });

  test("is logged only as far as it's let through", async () => {
    const log = vi.spyOn(console, "info").mockReturnValue();

    const responses = await loopFrom("192.0.2.3");

    const accepted = responses.filter(({ status }) => status === 204);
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
