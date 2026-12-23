import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";

// The tunnel renders nothing on the server.
vi.mock("@/scene/ui", () => ({
  ui: { In: ({ children }: { children: ReactNode }) => children },
}));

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
