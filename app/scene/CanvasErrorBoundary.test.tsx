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
  const boundary = new CanvasErrorBoundary({ children: null });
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
  const boundary = new CanvasErrorBoundary({ children: null });
  boundary.state = { failure: "noWebGL", reason: "FEATURE_FAILURE" };

  const markup = renderToStaticMarkup(boundary.render());

  expect(markup).toContain("FEATURE_FAILURE");
});

it("links to a test of the WebGL version three needs", () => {
  const boundary = new CanvasErrorBoundary({ children: null });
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
