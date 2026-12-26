import { atom } from "jotai";

import type { Countdown, TimeWarning } from "@/state/countSecondsLeft";
import {
  areBetsLockedAtom,
  displayedRouletteViewAtom,
  yourSeatAtom,
} from "@/state/rouletteAtoms";
import { isBettingOpenAtom } from "@/state/rouletteBets";
import { connectionAtom, connectionStatusAtom } from "@/state/table";

type BettingCountdown = Countdown<"betting">;

/** Whether the table waits for you to say you're done betting. */
export const isYourMoveAtom = atom((get) => {
  const seat = get(yourSeatAtom);
  return (
    get(isBettingOpenAtom) &&
    seat !== null &&
    get(displayedRouletteViewAtom)?.seats[seat]?.isReady === false
  );
});

/** The betting window on screen, or null while none is open, the link is down or the table has no time limits. One opened while the ball still rolled is longer than its length until the wheel stops. */
export const rouletteCountdownAtom = atom((get): BettingCountdown | null => {
  const view = get(displayedRouletteViewAtom);
  if (
    view === null ||
    view.deadline === null ||
    get(connectionAtom)?.hasTimeLimits !== true ||
    get(connectionStatusAtom) !== "online" ||
    get(areBetsLockedAtom)
  ) {
    return null;
  }
  return {
    ...view.deadline,
    lengthMs: view.rules.bettingWindowMs,
    isYours: get(isYourMoveAtom),
  };
});

/** The whole seconds left to bet, counted while there's a countdown. */
export const rouletteSecondsLeftAtom = atom<number | null>(null);

/** Said once in each window that's waiting for you, or null. */
export const rouletteTimeWarningAtom = atom<TimeWarning<"betting"> | null>(
  null,
);
