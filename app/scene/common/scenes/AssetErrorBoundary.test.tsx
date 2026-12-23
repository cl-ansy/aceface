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
  const covering = (markup.match(/<div[^>]*>/g) ?? []).filter(
    (element) =>
      element.includes("inset-0") && element.includes("pointer-events-auto"),
  );

  expect(covering).toEqual([]);
});
