import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import TableMenu from "@/scene/blackjack/TableMenu";

it("names its button Menu before the table's first view", () => {
  const markup = renderToStaticMarkup(
    <Provider store={createStore()}>
      <TableMenu />
    </Provider>,
  );

  expect(markup).toMatch(/<button[^>]*aria-label="Menu"/);
});
