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
  NO_SEAT_STATS,
  NO_STRATEGY_STATS,
  NO_TABLE_STATS,
  tableRulesSchema,
} from "@aceface/engine/blackjack";

import type { TableConnection } from "@/connection/blackjack";
import type {
  ConnectionStatus,
  SeatNames,
  StoppedStatus,
} from "@/connection/TableConnection";
import { MAIN_TABLE } from "@/connection/tablePath";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";

/** The table this page is for: `main` or a code. */
export const currentTableAtom = atom(MAIN_TABLE);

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

export const NO_SEAT_NAMES: SeatNames = new Map();

/** Who's in each seat, as the table last said. A seat just taken has no name for a moment. */
export const seatNamesAtom = atom(NO_SEAT_NAMES);

/**
 * Whether the round's `opensAt` has passed, so the table takes actions on
 * it. The scene can be ahead of it, as it is with reduced motion.
 */
export const roundOpenAtom = atom(true);

/** The last event your controls wait for, or null to wait for the latest view. */
export const awaitedSeqAtom = atom<number | null>(null);

/**
 * Whether the scene shows everything that's happened to you. Other seats'
 * chips and cards can still be landing.
 */
export const caughtUpAtom = atom((get) => {
  const latest = get(tableViewAtom);
  const displayed = get(displayedViewAtom);
  return (
    latest !== null &&
    displayed !== null &&
    displayed.seq >= (get(awaitedSeqAtom) ?? latest.seq)
  );
});

/** How your link to the table stands, as the connection last said. */
export const connectionStatusAtom = atom<ConnectionStatus>("connecting");

/** Why you're not at the table, held while you try again, or null. */
export const stoppedStatusAtom = atom<StoppedStatus | null>(null);

/** How long you can be without a link before the screen says so. */
export const LINK_NOTICE_DELAY_MS = 1500;

/** What the screen says about a link that's been missing for LINK_NOTICE_DELAY_MS. */
export type LinkNotice = Extract<
  ConnectionStatus,
  "connecting" | "reconnecting"
>;

export const linkNoticeAtom = atom<LinkNotice | null>(null);

/**
 * What the status region says about the events that last landed. Each has
 * its own id, so a line that repeats the one before is still read out.
 */
export type Announcement = { readonly id: number; readonly text: string };

export const announcementAtom = atom<Announcement | null>(null);

/** The seat the table took from you for not betting, with what you had there. It's up until you act or sit again. */
export const lostSeatAtom = atom<{ readonly balanceCents: number } | null>(
  null,
);

export const connectionAtom = atom<TableConnection | null>(null);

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

/** Tries again after a status that waits for you to. */
export const reconnectAtom = atom(null, (get) => {
  get(connectionAtom)?.reconnect();
});

/**
 * The seat you left mid-round, until that round is over on screen. A screen
 * reader still hears how its hands turn out, and you can't sit until then.
 */
export const leftSeatAtom = atom<SeatNumber | null>(null);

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

/** Your balance as the table holds it, for limits on what you can send. */
export const latestBalanceCentsAtom = atom((get) => {
  const view = get(tableViewAtom);
  const you = get(youAtom);
  return (you && view?.seats[you.seat]?.balanceCents) ?? null;
});
