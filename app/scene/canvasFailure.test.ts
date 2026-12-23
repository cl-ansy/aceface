import { afterEach, expect, it, vi } from "vitest";

import { reportFailure, webGLFailureReason } from "@/scene/canvasFailure";

const REASON = "WebGL creation failed: \n* tryANGLE (FEATURE_FAILURE)";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubCanvas(statusMessage: string) {
  const canvas = new EventTarget();
  const getContext = () => {
    canvas.dispatchEvent(
      Object.assign(new Event("webglcontextcreationerror"), { statusMessage }),
    );
    return null;
  };
  vi.stubGlobal("document", {
    createElement: () => Object.assign(canvas, { getContext }),
  });
}

function stubFetch() {
  const fetchStub = vi.fn<typeof fetch>(async () => new Response());
  vi.stubGlobal("fetch", fetchStub);
  return fetchStub;
}

it("hears the browser's reason for having no WebGL", () => {
  stubCanvas(REASON);

  expect(webGLFailureReason()).toBe(REASON);
});

it("has no reason when the browser gives an empty one", () => {
  stubCanvas("");

  expect(webGLFailureReason()).toBeNull();
});

it("reports the failure to the server", async () => {
  const fetchStub = stubFetch();
  const error = new Error("No context");
  error.stack = "at Canvas";

  await reportFailure("noWebGL", error, REASON);

  expect(fetchStub).toHaveBeenCalledExactlyOnceWith(
    "/api/canvas-failures",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        kind: "noWebGL",
        message: "No context",
        stack: "at Canvas",
        reason: REASON,
      }),
    }),
  );
});

it("lets a report that can't be sent go", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("Offline");
  });

  await expect(
    reportFailure("crashed", new Error("A bug"), null),
  ).resolves.toBeUndefined();
});
