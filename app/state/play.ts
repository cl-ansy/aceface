import { atom } from "jotai";

import type {
  PlayerAction,
  SeatNumber,
  LegalAction,
  Phase,
  StrategyStats,
} from "@aceface/engine/blackjack";
import {
  addDecision,
  SEAT_NUMBERS,
  sitRejection,
} from "@aceface/engine/blackjack";

import { openCountdown } from "@/state/countdown";
import type { Countdown } from "@/state/countdown";
import type { TimeWarning } from "@/state/countSecondsLeft";
import { caughtUpAtom } from "@/state/game";
import {
  canSendAtom,
  rejectionAtom,
  sendActionAtom,
  sentMessageAtom,
} from "@/state/sending";
import {
  connectionAtom,
  connectionStatusAtom,
  leftSeatAtom,
  lostSeatAtom,
  roundOpenAtom,
} from "@/state/table";
import {
  displayedViewAtom,
  hasBetOutAtom,
  strategyStatsAtom,
  tableViewAtom,
  youAtom,
  yourSeatsAtom,
} from "@/state/tableViews";
import { leaveForLobbyAtom } from "@/state/switching";
import { usableWalletAtom } from "@/state/wallet";

/**
 * The first action you sent for the decision you're on, with the stats it
 * makes once the table takes it. The table can refuse it, or never answer.
 */
export const pendingDecisionAtom = atom<{
  readonly action: PlayerAction;
  readonly seat: SeatNumber;
  readonly stats: StrategyStats;
} | null>(null);

export const sendIntentAtom = atom(null, (get, set, action: PlayerAction) => {
  const view = get(tableViewAtom);
  const you = get(youAtom);
  if (you === null || !get(canSendAtom)) {
    return;
  }
  const { seat } = you;
  const actions = get(legalActionsAtom);
  if (view && actions !== null && get(pendingDecisionAtom) === null) {
    const before = get(strategyStatsAtom);
    const stats = addDecision(before, view, seat, actions, action);
    if (stats !== before) {
      set(pendingDecisionAtom, { action, seat, stats });
    }
  }
  set(sendActionAtom, action);
});

/** Leaves your seat for the lobby, or only leaves it where there's none to go to. */
export const leaveSeatAtom = atom(null, (_get, set) => {
  if (!set(leaveForLobbyAtom)) {
    set(sendIntentAtom, { type: "leave" });
  }
});

/** Sits you down with your whole balance. */
export const sitAtom = atom(null, (get, set, seat: SeatNumber) => {
  if (!get(canSendAtom) || !get(openSeatsAtom).includes(seat)) {
    return;
  }
  set(rejectionAtom, null);
  set(lostSeatAtom, null);
  set(sentMessageAtom, { kind: "sit" });
  get(connectionAtom)?.sit(seat);
});

/** The whole seconds left in the open window, counted while there's a countdown. */
export const secondsLeftAtom = atom<number | null>(null);

/** Said once in each window that's waiting for you, or null. */
export const timeWarningAtom = atom<TimeWarning<Countdown["timer"]> | null>(
  null,
);

// Shared empties, so an atom with nothing to show keeps its value across
// updates and its components don't re-render.
const NO_ACTIONS: ReadonlyArray<LegalAction> = Object.freeze([]);
const NO_OPEN_SEATS: ReadonlyArray<SeatNumber> = Object.freeze([]);

/**
 * What the table offers you now, once everything that's happened to you has
 * landed and the round is open. It's what the bar shows, so it stays put
 * while the table can't hear you. The table lets you leave with a bet out, but
 * the game doesn't offer it.
 */
export const offeredActionsAtom = atom((get) => {
  const latest = get(tableViewAtom);
  if (latest === null) {
    return null;
  }
  if (!get(caughtUpAtom) || !get(roundOpenAtom)) {
    return NO_ACTIONS;
  }
  const actions = get(youAtom)?.actions ?? null;
  return actions !== null && get(hasBetOutAtom)
    ? actions.filter((action) => action !== "leave")
    : actions;
});

/**
 * The window open on screen, or null while there's nothing to count down: the
 * table has no time limits, the link is down, or the deal is still landing.
 * One that's waiting for you starts once your controls do.
 */
export const countdownAtom = atom((get): Countdown | null => {
  const view = get(displayedViewAtom);
  if (
    view === null ||
    get(connectionAtom)?.hasTimeLimits !== true ||
    get(connectionStatusAtom) !== "online" ||
    !get(roundOpenAtom)
  ) {
    return null;
  }
  const countdown = openCountdown(view, get(youAtom)?.seat ?? null);
  return countdown?.isYours === true && !get(caughtUpAtom) ? null : countdown;
});

/** What you can do now: what's offered, while the table can hear you. */
export const legalActionsAtom = atom((get) => {
  const offered = get(offeredActionsAtom);
  return offered === null || get(canSendAtom) ? offered : NO_ACTIONS;
});

/**
 * Whether a bet can go in: only once everything that's happened to you has
 * landed, so a bet still landing can't be placed again against a balance the
 * scene doesn't show yet. Other seats' bets can still be landing.
 */
export const canBetAtom = atom((get) => get(caughtUpAtom) && get(canSendAtom));

/** The phases in which a seat can bet. */
export const OPEN_FOR_BETS: ReadonlySet<Phase> = new Set([
  "waiting",
  "betting",
]);

/**
 * Whether you're placing a bet the table can take: betting is open on
 * screen, you have no bet in yet, and a bet can go in. Until your last one
 * has landed, the latest balance can already be down by it, so nothing
 * should be fitted to it.
 */
export const placingBetAtom = atom((get) => {
  const view = get(displayedViewAtom);
  const you = get(youAtom);
  return (
    view !== null &&
    you !== null &&
    OPEN_FOR_BETS.has(view.phase) &&
    (view.seats[you.seat]?.betCents ?? null) === null &&
    get(canBetAtom)
  );
});

/**
 * The seats you could sit in, by the latest view and the scene's both, so a
 * box with someone's chips still leaving it isn't one. There are none until
 * a hand you left is over, as the table won't seat you before then.
 */
export const openSeatsAtom = atom((get) => {
  const latest = get(tableViewAtom);
  const displayed = get(displayedViewAtom);
  const wallet = get(usableWalletAtom);
  if (
    latest === null ||
    displayed === null ||
    wallet === null ||
    get(leftSeatAtom) !== null ||
    !get(caughtUpAtom)
  ) {
    return NO_OPEN_SEATS;
  }
  const held = get(yourSeatsAtom).map(({ seat }) => seat);
  return sitRejection(latest.rules, held, wallet.balanceCents) === null
    ? SEAT_NUMBERS.filter(
        (seat) =>
          latest.seats[seat] === undefined &&
          displayed.seats[seat] === undefined,
      )
    : NO_OPEN_SEATS;
});
