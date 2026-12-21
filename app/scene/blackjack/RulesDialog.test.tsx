import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import RulesDialog from "@/scene/blackjack/RulesDialog";
import { tableViewAtom } from "@/state/blackjackAtoms";

const SEAT = 3;

it("opens the rules dialog from the placard", () => {
  const store = createStore();
  store.set(tableViewAtom, viewFor(seatedTable([SEAT]), SEAT));

  const markup = renderToStaticMarkup(
    <Provider store={store}>
      <RulesDialog />
    </Provider>,
  );

  expect(markup).toMatch(
    /<button(?=[^>]*aria-haspopup="dialog")[^>]*aria-label="Table rules"/,
  );
});
