import { atom } from "jotai";

import { bestAction, chartSpot } from "@aceface/engine/blackjack";

import { legalActionsAtom, tableViewAtom } from "@/state/blackjackAtoms";

/** Whether the best action's button is marked. */
export const hintsOnAtom = atom(false);

export const cheatSheetOpenAtom = atom(false);

/** Basic strategy's pick once it's yours to make, or null while hints are off. */
export const hintAtom = atom((get) => {
  const view = get(tableViewAtom);
  const actions = get(legalActionsAtom);
  if (!get(hintsOnAtom) || !view?.you || actions === null) {
    return null;
  }
  return bestAction(view, view.you.seat, actions);
});

/** Where the hand you're deciding on stands on the cheat sheet. */
export const chartSpotAtom = atom((get) => {
  const view = get(tableViewAtom);
  const actions = get(legalActionsAtom);
  if (!view?.you || actions === null) {
    return null;
  }
  return chartSpot(view, view.you.seat, actions);
});
