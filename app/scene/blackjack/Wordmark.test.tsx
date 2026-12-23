import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import Wordmark from "@/scene/blackjack/Wordmark";

it("names the game for a screen reader", () => {
  expect(renderToStaticMarkup(<Wordmark />)).toMatch(
    /role="img"[^>]*aria-label="Gambaly"/,
  );
});
