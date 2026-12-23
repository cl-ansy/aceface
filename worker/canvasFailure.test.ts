import { exports } from "cloudflare:workers";
import { afterEach, expect, test, vi } from "vitest";

const ORIGIN = "https://gambaly.com";
const FAILURE = {
  kind: "noWebGL",
  message: "Error creating WebGL context.",
  stack: "at Canvas",
  reason: "tryANGLE (FEATURE_FAILURE_EGL_NO_CONFIG)",
};

afterEach(() => {
  vi.restoreAllMocks();
});

function report(body: string, origin = ORIGIN): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/canvas-failures`, {
    method: "POST",
    headers: { origin, "user-agent": "Firefox" },
    body,
  });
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
  const response = await report(body, origin);

  expect(response.status).toBe(status);
});
