import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { BottomBar } from "@/scene/blackjack/bar/BottomBar";
import CheatSheet from "@/scene/blackjack/panels/CheatSheet";
import { displayedViewAtom, tableViewAtom } from "@/state/blackjackAtoms";
import { strategyPanelAtom } from "@/state/strategyAtoms";
import type { StrategyPanel } from "@/state/strategyAtoms";

const SEAT = 3;
const BET_CENTS = 1000;
const ELEVEN_V_SIX: Hand = ["H5", "D6", "S6", "CT"];
const SIXTEEN_V_TEN: Hand = ["ST", "DT", "H6", "C8"];
const NINETEEN_V_ACE: Hand = ["HT", "DA", "S9", "C8"];

function markup(
  element: ReactNode,
  {
    shoeTop = ELEVEN_V_SIX,
    panel = "closed",
  }: { shoeTop?: Hand; panel?: StrategyPanel } = {},
): string {
  const { state } = applied(seatedTable([SEAT], { shoeTop }), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  });
  const view = viewFor(state, [SEAT]);
  const store = createStore();
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  store.set(strategyPanelAtom, panel);
  return renderToStaticMarkup(<Provider store={store}>{element}</Provider>);
}

/** The text of each button marked with a hint. */
function markedButtons(html: string): Array<string> {
  return html
    .split("<button")
    .filter((button) => button.includes("(hint)"))
    .map((button) => />([^<]+)</.exec(button)?.[1] ?? "");
}

describe("hints", () => {
  it("mark the button of basic strategy's play", () => {
    const html = markup(<BottomBar />, { panel: "open" });

    expect(markedButtons(html)).toEqual(["Double"]);
  });

  it("mark Decline when insurance is offered", () => {
    const html = markup(<BottomBar />, {
      shoeTop: NINETEEN_V_ACE,
      panel: "open",
    });

    expect(markedButtons(html)).toEqual(["Decline"]);
  });

  it("mark Surrender when it's basic strategy's play", () => {
    const html = markup(<BottomBar />, {
      shoeTop: SIXTEEN_V_TEN,
      panel: "open",
    });

    expect(markedButtons(html)).toEqual(["Surrender"]);
  });

  it("mark nothing while basic strategy is closed", () => {
    expect(markedButtons(markup(<BottomBar />))).toEqual([]);
  });
});

describe("CheatSheet", () => {
  it("clears a phone's notch at each side", () => {
    expect(markup(<CheatSheet />, { panel: "open" })).toMatch(
      /<section[^>]*safe-area-inset-right[^>]*safe-area-inset-left/,
    );
  });

  it("stays away until it's opened", () => {
    expect(markup(<CheatSheet />)).toBe("");
  });

  it("marks the one cell your hand is on", () => {
    const html = markup(<CheatSheet />, { panel: "open" });

    expect(html.match(/<td aria-current="true"/g)).toHaveLength(1);
  });

  it("hides the chart while it's collapsed", () => {
    expect(markup(<CheatSheet />, { panel: "collapsed" })).not.toContain(
      "<table",
    );
  });
});
