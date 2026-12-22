import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { BottomBar } from "@/scene/blackjack/BottomBar";
import CheatSheet from "@/scene/blackjack/CheatSheet";
import { displayedViewAtom, tableViewAtom } from "@/state/blackjackAtoms";
import { cheatSheetOpenAtom, hintsOnAtom } from "@/state/strategyAtoms";

const SEAT = 3;
const BET_CENTS = 1000;
const ELEVEN_V_SIX: Hand = ["H5", "D6", "S6", "CT"];
const NINETEEN_V_ACE: Hand = ["HT", "DA", "S9", "C8"];

function markup(
  element: ReactNode,
  {
    shoeTop = ELEVEN_V_SIX,
    hintsOn = false,
    cheatSheetOpen = false,
  }: { shoeTop?: Hand; hintsOn?: boolean; cheatSheetOpen?: boolean } = {},
): string {
  const { state } = applied(seatedTable([SEAT], { shoeTop }), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  });
  const view = viewFor(state, SEAT);
  const store = createStore();
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  store.set(hintsOnAtom, hintsOn);
  store.set(cheatSheetOpenAtom, cheatSheetOpen);
  return renderToStaticMarkup(<Provider store={store}>{element}</Provider>);
}

/** The text of each button marked as the best play. */
function markedButtons(html: string): Array<string> {
  return html
    .split("<button")
    .filter((button) => button.includes("(best play)"))
    .map((button) => />([^<]+)</.exec(button)?.[1] ?? "");
}

describe("hints", () => {
  it("mark the best action's button", () => {
    const html = markup(<BottomBar />, { hintsOn: true });

    expect(markedButtons(html)).toEqual(["Double"]);
  });

  it("mark Decline when insurance is offered", () => {
    const html = markup(<BottomBar />, {
      shoeTop: NINETEEN_V_ACE,
      hintsOn: true,
    });

    expect(markedButtons(html)).toEqual(["Decline"]);
  });

  it("mark nothing while they're off", () => {
    expect(markedButtons(markup(<BottomBar />))).toEqual([]);
  });
});

describe("CheatSheet", () => {
  it("stays away until it's opened", () => {
    expect(markup(<CheatSheet />)).toBe("");
  });

  it("marks the one cell your hand is on", () => {
    const html = markup(<CheatSheet />, { cheatSheetOpen: true });

    expect(html.match(/<td aria-current="true"/g)).toHaveLength(1);
  });
});
