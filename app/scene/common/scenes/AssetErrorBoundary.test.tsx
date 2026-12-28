import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, expect, it, vi } from "vitest";

import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";

vi.hoisted(() => vi.resetModules());
// The tunnel renders nothing on the server.
vi.mock("@/scene/ui", () => ({
  ui: { In: ({ children }: { children: ReactNode }) => children },
}));

afterAll(() => vi.resetModules());

afterEach(() => {
  vi.unstubAllGlobals();
});

it("takes the pointer only on its band, so the menu above it still works", () => {
  // Error boundaries don't catch on the server, so the test sets the failure.
  const boundary = new AssetErrorBoundary({ children: null });
  boundary.state = AssetErrorBoundary.getDerivedStateFromError();

  const markup = renderToStaticMarkup(boundary.render());
  const [band = "", ...rest] = [
    ...markup.matchAll(/<div class="([^"]*)"/g),
  ].map(([, classes = ""]) => classes);

  expect(rest).toEqual([]);
  expect(band.split(/\s+/)).toContain("pointer-events-auto");
  expect(band).not.toMatch(/\b(inset-0|inset-y-0|h-full|h-screen)\b/);
});

it("reports what failed to the server", () => {
  const fetchStub = vi.fn<typeof fetch>(async () => new Response());
  vi.stubGlobal("fetch", fetchStub);
  const boundary = new AssetErrorBoundary({ children: null });

  boundary.componentDidCatch(new Error("Could not load Blackjack.glb"));

  expect(fetchStub).toHaveBeenCalledExactlyOnceWith(
    "/api/canvas-failures",
    expect.objectContaining({
      body: expect.stringContaining(
        '"kind":"crashed","message":"Could not load Blackjack.glb"',
      ),
    }),
  );
});
