import { renderToStaticMarkup } from "react-dom/server";
import { WebGLRenderer } from "three";
import { afterEach, expect, it, vi } from "vitest";

import CanvasErrorBoundary from "@/scene/CanvasErrorBoundary";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Error boundaries don't catch on the server, so this hands over the error.
function markupAfter(draw: () => void): string {
  const boundary = new CanvasErrorBoundary({ table: null, children: null });
  try {
    draw();
  } catch (error) {
    boundary.state = CanvasErrorBoundary.getDerivedStateFromError(error);
  }
  return renderToStaticMarkup(boundary.render());
}

it("says how to get WebGL when three can't start it", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("document", {
    createElementNS: () => ({
      style: {},
      setAttribute: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      getContext: () => null,
    }),
  });

  const markup = markupAfter(() => {
    void new WebGLRenderer();
  });

  expect(markup).toContain("hardware acceleration");
});

it("shows what the browser said", () => {
  const boundary = new CanvasErrorBoundary({ table: null, children: null });
  boundary.state = { failure: "noWebGL", reason: "FEATURE_FAILURE" };

  const markup = renderToStaticMarkup(boundary.render());

  expect(markup).toContain("FEATURE_FAILURE");
});

it("links to a test of the WebGL version three needs", () => {
  const boundary = new CanvasErrorBoundary({ table: null, children: null });
  boundary.state = { failure: "noWebGL", reason: null };

  const markup = renderToStaticMarkup(boundary.render());

  expect(markup).toContain('href="https://get.webgl.org/webgl2/"');
});

it("doesn't blame WebGL for any other error", () => {
  const markup = markupAfter(() => {
    throw new Error("A bug in the scene");
  });

  expect(markup).toContain("The table stopped working");
});

it("reports a crash to the server", () => {
  const fetchStub = vi.fn<typeof fetch>(async () => new Response());
  vi.stubGlobal("fetch", fetchStub);
  const boundary = new CanvasErrorBoundary({ table: null, children: null });
  // It's never mounted, so React would warn about setting its state.
  vi.spyOn(boundary, "setState").mockImplementation(() => {});

  boundary.componentDidCatch(new Error("A bug in the HUD"));

  expect(fetchStub).toHaveBeenCalledExactlyOnceWith(
    "/api/canvas-failures",
    expect.objectContaining({
      body: expect.stringContaining(
        '"kind":"crashed","message":"A bug in the HUD"',
      ),
    }),
  );
});
