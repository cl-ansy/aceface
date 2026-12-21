import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MARKER_CENTS } from "@aceface/engine/blackjack";

import TableCorner from "@/scene/blackjack/TableCorner";
import { debtCentsAtom } from "@/state/blackjackAtoms";

function cornerOwing(debtCents: number): string {
  const store = createStore();
  store.set(debtCentsAtom, debtCents);
  return renderToStaticMarkup(
    <Provider store={store}>
      <TableCorner />
    </Provider>,
  );
}

describe("TableCorner", () => {
  it("hides the debt while you owe nothing", () => {
    expect(cornerOwing(0)).not.toContain("Debt");
  });

  it("shows the debt once you owe a marker", () => {
    expect(cornerOwing(MARKER_CENTS)).toContain("Debt");
  });
});
