import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import StyleGuide from "@/dev/StyleGuide";

beforeEach(() => {
  vi.stubGlobal("document", { documentElement: {} });
  vi.stubGlobal("getComputedStyle", () => ({
    getPropertyValue: () => "#000000",
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("has a button that closes it", () => {
  const markup = renderToStaticMarkup(
    <Provider store={createStore()}>
      <StyleGuide onClose={() => {}} />
    </Provider>,
  );

  expect(markup).toMatch(/<button[^>]*>Close<\/button>/);
});
