import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import Blackjack from "@/scene/blackjack/Blackjack";

vi.mock("@/scene/Canvas", () => ({ default: () => null }));
vi.mock("@/scene/CanvasErrorBoundary", () => ({ default: () => null }));

it("renders nothing outside the error boundary", () => {
  expect(renderToStaticMarkup(<Blackjack />)).toBe("");
});
