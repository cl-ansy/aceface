import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import AssetErrorBoundary from "@/scene/common/scenes/AssetErrorBoundary";

// The tunnel renders nothing on the server.
vi.mock("@/scene/ui", () => ({
  ui: { In: ({ children }: { children: ReactNode }) => children },
}));

it("takes the pointer only on its panel, so the menu under it still works", () => {
  // Error boundaries don't catch on the server, so the test sets the failure.
  const boundary = new AssetErrorBoundary({ children: null });
  boundary.state = AssetErrorBoundary.getDerivedStateFromError();

  const markup = renderToStaticMarkup(boundary.render());
  const [overlay, panel] = markup.match(/<div[^>]*>/g) ?? [];

  expect([overlay, panel]).toEqual([
    expect.not.stringContaining("pointer-events-auto"),
    expect.stringContaining("pointer-events-auto"),
  ]);
});
