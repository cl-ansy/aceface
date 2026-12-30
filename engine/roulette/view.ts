import type { TableEvent } from "./events.ts";
import { legalActions } from "./reducer.ts";
import type { LegalAction } from "./reducer.ts";
import { SEAT_NUMBERS } from "./rules.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { balanceOf } from "./state.ts";
import type {
  Bets,
  Phase,
  RoundSummary,
  TableState,
  TimerName,
} from "./state.ts";
import type { Pocket } from "./wheel.ts";

export type SeatView = {
  readonly balanceCents: number;
  readonly bets: Bets;
  readonly isReady: boolean;
};

export type RoundView = {
  /** Null while the ball is still rolling. */
  readonly pocket: Pocket | null;
};

export type YourSeat = {
  readonly seat: SeatNumber;
  /** What you can do now, besides setting bets. */
  readonly actions: ReadonlyArray<LegalAction>;
  /** What you last had down as bets locked, to bet again. */
  readonly lastBets: Bets;
};

type YouView = {
  /** Each seat you hold, in seat order. Never empty. */
  readonly seats: ReadonlyArray<YourSeat>;
};

/** The open window's timer. Its full length is the rule's, counted back from `at`. */
export type DeadlineView = {
  readonly timer: Exclude<TimerName, "idle">;
  /** By the host's clock. */
  readonly at: number;
};

export type TableView = {
  /** The seq of the last event this view reflects, 0 before any event. */
  readonly seq: number;
  readonly rules: TableRules;
  readonly phase: Phase;
  readonly seats: Readonly<Partial<Record<SeatNumber, SeatView>>>;
  /** Null in every view a host sends. `applyClientEvent` sets it between a spin's events. */
  readonly round: RoundView | null;
  /** The last spin, until bets lock for the next. */
  readonly lastRound: RoundSummary | null;
  /** When the last spin's ball lands on screen, by the host's clock. Null before any spin. */
  readonly ballLandsAt: number | null;
  /** Where the ball landed in the last spins, newest first. */
  readonly pastPockets: ReadonlyArray<Pocket>;
  /** Null when no window is open. The wait for a first bet has a timer too, which no client is told of. */
  readonly deadline: DeadlineView | null;
  /** Null while you hold no seat. */
  readonly you: YouView | null;
};

/** Every event is public, since a number is drawn only as it's sent. */
export type ClientEvent = TableEvent;

function seatsView(state: TableState): TableView["seats"] {
  const seats: Partial<Record<SeatNumber, SeatView>> = {};
  for (const seat of SEAT_NUMBERS) {
    const seatState = state.seats[seat];
    if (seatState) {
      const { bets, isReady } = seatState;
      const balanceCents = balanceOf(state, seatState);
      seats[seat] = { balanceCents, bets, isReady };
    }
  }
  return seats;
}

function youView(
  state: TableState,
  heldSeats: ReadonlyArray<SeatNumber>,
): YouView | null {
  if (heldSeats.length === 0) {
    return null;
  }
  return {
    seats: SEAT_NUMBERS.filter((seat) => heldSeats.includes(seat)).map(
      (seat) => ({
        seat,
        actions: legalActions(state, seat),
        lastBets: state.seats[seat]?.lastBets ?? {},
      }),
    ),
  };
}

function deadlineView({ nextDeadline }: TableState): DeadlineView | null {
  if (nextDeadline === null || nextDeadline.timer === "idle") {
    return null;
  }
  return { timer: nextDeadline.timer, at: nextDeadline.at };
}

/** What the holder of these seats sees, or a spectator with none. */
export function viewFor(
  state: TableState,
  heldSeats: ReadonlyArray<SeatNumber>,
): TableView {
  return {
    seq: state.seq,
    rules: state.rules,
    phase: state.phase,
    seats: seatsView(state),
    round: state.round,
    lastRound: state.lastRound,
    ballLandsAt: state.ballLandsAt,
    pastPockets: state.pastPockets,
    deadline: deadlineView(state),
    you: youView(state, heldSeats),
  };
}

export function redactEvent(event: TableEvent): ClientEvent {
  return event;
}
