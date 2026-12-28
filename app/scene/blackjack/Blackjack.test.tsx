import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, expect, it, vi } from "vitest";

import Blackjack from "@/scene/blackjack/Blackjack";

type Boundary = (props: { children: ReactNode }) => ReactNode;

const boundary = vi.hoisted(() => vi.fn<Boundary>());

vi.hoisted(() => vi.resetModules());
vi.mock("@/scene/Canvas", () => ({ default: () => <canvas /> }));
vi.mock("@/scene/CanvasErrorBoundary", () => ({ default: boundary }));

afterAll(() => vi.resetModules());

it("renders nothing outside the error boundary", () => {
  boundary.mockImplementation(() => null);

  expect(renderToStaticMarkup(<Blackjack />)).toBe("");
});

it("gives the canvas a boundary of its own, so the HUD outlives it", () => {
  boundary.mockImplementation(({ children }) => (
    <div data-boundary>{children}</div>
  ));

  expect(renderToStaticMarkup(<Blackjack />)).toContain(
    '<div data-boundary="true"><canvas></canvas></div>',
  );
});
