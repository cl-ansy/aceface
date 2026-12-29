import { renderToStaticMarkup } from "react-dom/server";
import { createStore, Provider } from "jotai";
import { expect, it } from "vitest";

import Wordmark from "@/scene/common/hud/Wordmark";
import { isGlidingAtom } from "@/state/lobbyScene";

it("names the game for a screen reader", () => {
  expect(renderToStaticMarkup(<Wordmark />)).toMatch(
    /role="img"[^>]*aria-label="Gambaly"/,
  );
});

it("is hidden while the camera is between the lobby and a table", () => {
  const store = createStore();
  store.set(isGlidingAtom, true);

  const markup = renderToStaticMarkup(
    <Provider store={store}>
      <Wordmark />
    </Provider>,
  );

  expect(markup).toMatch(/role="img"[^>]*class="[^"]*\binvisible\b/);
});
