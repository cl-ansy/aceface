import { atom } from "jotai";

import { basicAction, chartSpot } from "@aceface/engine/blackjack";

import {
  offeredActionsAtom,
  tableViewAtom,
  youAtom,
} from "@/state/blackjackAtoms";

export type StrategyPanel = "closed" | "collapsed" | "open";

/** The basic strategy panel. The hint shows until it's closed. */
export const strategyPanelAtom = atom<StrategyPanel>("closed");

/** Basic strategy's pick once it's yours to make, or null while its panel is closed. */
export const hintAtom = atom((get) => {
  const view = get(tableViewAtom);
  const you = get(youAtom);
  const actions = get(offeredActionsAtom);
  if (
    get(strategyPanelAtom) === "closed" ||
    !view ||
    !you ||
    actions === null
  ) {
    return null;
  }
  return basicAction(view, you.seat, actions);
});

/** Where the hand you're deciding on stands on the chart. */
export const chartSpotAtom = atom((get) => {
  const view = get(tableViewAtom);
  const you = get(youAtom);
  const actions = get(offeredActionsAtom);
  if (!view || !you || actions === null) {
    return null;
  }
  return chartSpot(view, you.seat, actions);
});
