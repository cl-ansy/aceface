import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MARKER_CENTS, publicView, viewFor } from "@aceface/engine/blackjack";
import type { TableView } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import TableCorner from "@/scene/blackjack/TableCorner";
import {
  debtCentsAtom,
  displayedViewAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";

const SEAT = 3;
const SEATED_VIEW = viewFor(seatedTable([SEAT]), SEAT);

/** The corner for this view, the scene caught up with the table, owing this much. */
function corner(view: TableView | null, debtCents: number): string {
  const store = createStore();
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, view && publicView(view));
  store.set(debtCentsAtom, debtCents);
  return renderToStaticMarkup(
    <Provider store={store}>
      <TableCorner />
    </Provider>,
  );
}

describe("TableCorner", () => {
  it("shows the balance while you're seated", () => {
    expect(corner(SEATED_VIEW, 0)).toContain("Balance");
  });

  it("names the currency beside the balance for a screen reader", () => {
    expect(corner(SEATED_VIEW, 0)).toMatch(
      /1,000<\/span><span class="sr-only">credits</,
    );
  });

  it("shows the game's name", () => {
    expect(corner(SEATED_VIEW, 0)).toContain('aria-label="Gambaly"');
  });

  it("hides the debt while you owe nothing", () => {
    expect(corner(SEATED_VIEW, 0)).not.toContain("Debt");
  });

  it("renders nothing with no balance or debt to show", () => {
    expect(corner(null, 0)).toBe("");
  });

  it("shows the debt once you owe a marker", () => {
    expect(corner(SEATED_VIEW, MARKER_CENTS)).toContain("Debt");
  });
});
