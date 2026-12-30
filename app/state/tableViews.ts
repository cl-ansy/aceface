import { atom } from "jotai";
import { selectAtom } from "jotai/utils";

import type {
  PublicView,
  SeatNumber,
  ClientCard,
  SeatStats,
  StrategyStats,
  TableRules,
  TableStats,
  TableView,
  YourSeat,
} from "@aceface/engine/blackjack";
import {
  canTakeMarker,
  NO_SEAT_STATS,
  NO_STRATEGY_STATS,
  NO_TABLE_STATS,
  SEAT_NUMBERS,
  tableRulesSchema,
} from "@aceface/engine/blackjack";

import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import type { GameAtoms } from "@/state/games";

/** The latest view the table sent. */
export const tableViewAtom = atom<TableView | null>(null);

const RULE_NAMES = tableRulesSchema.keyof().options;

function rulesOf(view: TableView | null): TableRules | null {
  return view?.rules ?? null;
}

function areSameRules(a: TableRules | null, b: TableRules | null): boolean {
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      RULE_NAMES.every((name) => a[name] === b[name]))
  );
}

/** The table's rules, the same object until one changes, though each view brings its own copy. */
export const tableRulesAtom = selectAtom(tableViewAtom, rulesOf, areSameRules);

/**
 * The view as of the last event the scene has finished showing. The HUD
 * reads this, so nothing it says gets ahead of the cards.
 */
export const displayedViewAtom = atom<PublicView | null>(null);

/** What plays the table's events in the scene, or null while no connection is bound. */
export const timelineAtom = atom<Timeline | null>(null);

/** Your decisions against basic strategy since the connection was bound. */
export const strategyStatsAtom = atom<StrategyStats>(NO_STRATEGY_STATS);

/** Whether a seat has a bet placed, or a hand in the round that hasn't settled. */
function hasSeatBetOut(view: PublicView | null, seat: SeatNumber): boolean {
  if (view === null) {
    return false;
  }
  if ((view.seats[seat]?.betCents ?? null) !== null) {
    return true;
  }
  const { round } = view;
  // A departed seat's hands belong to the player who left it.
  return (
    round !== null &&
    !round.departedSeats.includes(seat) &&
    round.hands.some((hand) => hand.seat === seat && hand.settlement === null)
  );
}

/**
 * Whether you have a bet on the table, or still have one on screen. The table
 * settles every hand before the dealer's peek plays when they have blackjack,
 * so the latest view alone would give it away.
 */
export const hasBetOutAtom = atom((get) => {
  const seat = get(youAtom)?.seat;
  return (
    seat !== undefined &&
    (hasSeatBetOut(get(tableViewAtom), seat) ||
      hasSeatBetOut(get(displayedViewAtom), seat))
  );
});

/**
 * The seat you held in the round that's last landed, so the hands lying there
 * are yours. Null when you had none.
 */
export const lastRoundSeatAtom = atom<SeatNumber | null>(null);

/** Your seat's rounds since the connection was bound, each added as its end lands. */
export const seatStatsAtom = atom<SeatStats>(NO_SEAT_STATS);

/** The table's rounds since the connection was bound, each added as its end lands. */
export const tableStatsAtom = atom<TableStats>(NO_TABLE_STATS);

// Shared empties, so an atom with nothing to show keeps its value across
// updates and its components don't re-render.
const NO_CARDS: ReadonlyArray<ClientCard> = Object.freeze([]);
const NO_SEATS: ReadonlyArray<YourSeat> = Object.freeze([]);

/** This round's dealer cards, or the last round's until they're cleared. */
export const dealerCardsAtom = atom((get) => {
  const view = get(displayedViewAtom);
  return view && (view.round?.dealer ?? view.lastRound?.dealer ?? NO_CARDS);
});

/** The seats you hold, in seat order. */
export const yourSeatsAtom = atom(
  (get) => get(tableViewAtom)?.you?.seats ?? NO_SEATS,
);

/** The seats whose hands on the felt are yours. The last round's can be those of whoever sat there before you. */
export const yourHandSeatsAtom = atom((get): ReadonlyArray<SeatNumber> => {
  const held = get(yourSeatsAtom).map(({ seat }) => seat);
  return get(displayedViewAtom)?.round
    ? held
    : held.filter((seat) => seat === get(lastRoundSeatAtom));
});

/** The seat the controls act for: the only one you can hold until MAX_SEATS_PER_PLAYER goes up. */
export const youAtom = atom((get) => get(yourSeatsAtom)[0] ?? null);

/**
 * The seat you sit at: undefined until the table's first view, and null for
 * a spectator. A number, so it only notifies when you move seats.
 */
export const yourSeatAtom = atom((get) => {
  return get(tableViewAtom) === null ? undefined : (get(youAtom)?.seat ?? null);
});

const MIDDLE_SEAT = 4;
const MIDDLE_FIRST = SEAT_NUMBERS.toSorted(
  (a, b) => Math.abs(a - MIDDLE_SEAT) - Math.abs(b - MIDDLE_SEAT),
);

/** The empty seat nearest the middle, the lower of two as near, or the middle one when every seat is taken. By the latest view, since the scene still shows you in a seat you've only now left. Null before there's one. */
export const nearestEmptySeatAtom = atom((get): SeatNumber | null => {
  const view = get(tableViewAtom);
  return view === null
    ? null
    : (MIDDLE_FIRST.find((seat) => view.seats[seat] === undefined) ??
        MIDDLE_SEAT);
});

/** Whether the table would lend you a marker at your seat. */
export const isSeatBrokeAtom = atom((get) => {
  const view = get(tableViewAtom);
  const you = get(youAtom);
  return view !== null && you !== null && canTakeMarker(view, you.seat);
});

export const BLACKJACK_GAME_ATOMS: GameAtoms<TableView> = {
  latestView: tableViewAtom,
  displayedView: displayedViewAtom,
  hasBetOut: hasBetOutAtom,
  isSeatBroke: isSeatBrokeAtom,
};
