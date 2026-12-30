import type { CardName } from "../cards.ts";
import type { CardTarget, TableEvent, TableEventBody } from "./events.ts";
import { legalActions } from "./reducer.ts";
import type { LegalAction } from "./reducer.ts";
import { SEAT_NUMBERS } from "./rules.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { balanceOf, HOLE_CARD_INDEX } from "./state.ts";
import type {
  Hand,
  HandStatus,
  InsuranceOffer,
  Phase,
  Round,
  RoundSummary,
  Settlement,
  TableState,
  TimerName,
} from "./state.ts";

export const HIDDEN_CARD = "hidden";

export type ClientCard = CardName | typeof HIDDEN_CARD;

/** The seats a viewer holds. With none, they see what a spectator sees. */
export type Viewer = ReadonlyArray<SeatNumber> | "spectator";

type SeatView = {
  readonly balanceCents: number;
  readonly betCents: number | null;
  readonly satOut: boolean;
};

export type HandView = {
  readonly id: number;
  readonly seat: SeatNumber;
  readonly cards: Hand;
  readonly betCents: number;
  readonly fromSplit: boolean;
  readonly doubled: boolean;
  readonly status: HandStatus;
  readonly settlement: Settlement | null;
};

export type RoundView = {
  readonly dealer: ReadonlyArray<ClientCard>;
  readonly holeCardRevealed: boolean;
  readonly hands: ReadonlyArray<HandView>;
  readonly insurance: ReadonlyArray<InsuranceOffer>;
  readonly departedSeats: ReadonlyArray<SeatNumber>;
  /** By the host's clock. The round's actions are refused until then. */
  readonly opensAt: number | null;
};

export type YourSeat = {
  readonly seat: SeatNumber;
  /** What you can do, once the round's `opensAt` has passed. */
  readonly actions: ReadonlyArray<LegalAction>;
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
  readonly round: RoundView | null;
  /** The last settled round, until the next bets lock. Its hole card is revealed. */
  readonly lastRound: RoundSummary | null;
  /** By the host's clock. Null when there's no last round, or its time isn't known. */
  readonly lastRoundEndedAt: number | null;
  readonly shoe: {
    readonly remaining: number;
    readonly cutCardReached: boolean;
  };
  /** Null when no window is open. The wait for a first bet has a timer too, which no client is told of. */
  readonly deadline: DeadlineView | null;
  /** Null while you hold no seat. */
  readonly you: YouView | null;
};

type ClientEventBody =
  | Exclude<TableEventBody, { type: "cardDealt" | "roundEnded" }>
  | { type: "roundEnded"; summary: RoundSummary; endedAt: number }
  | {
      type: "cardDealt";
      to: CardTarget;
      card: ClientCard;
      faceDown: boolean;
    };

export type ClientEvent = Readonly<ClientEventBody & { seq: number }>;

function dealerView(round: Round): ReadonlyArray<ClientCard> {
  return round.dealer.map((card, index) =>
    index === HOLE_CARD_INDEX && !round.holeCardRevealed ? HIDDEN_CARD : card,
  );
}

function roundView(round: Round): RoundView {
  return {
    dealer: dealerView(round),
    holeCardRevealed: round.holeCardRevealed,
    hands: round.hands.map((hand) => ({
      id: hand.id,
      seat: hand.seat,
      cards: hand.cards,
      betCents: hand.betCents,
      fromSplit: hand.fromSplit,
      doubled: hand.doubled,
      status: hand.status,
      settlement: hand.settlement,
    })),
    insurance: round.insurance,
    departedSeats: round.departedSeats,
    opensAt: round.opensAt,
  };
}

function seatsView(state: TableState): TableView["seats"] {
  const seats: Partial<Record<SeatNumber, SeatView>> = {};
  for (const seat of SEAT_NUMBERS) {
    const seatState = state.seats[seat];
    if (seatState) {
      seats[seat] = {
        balanceCents: balanceOf(state, seatState),
        betCents: seatState.betCents,
        satOut: seatState.satOut,
      };
    }
  }
  return seats;
}

function youView(state: TableState, viewer: Viewer): YouView | null {
  if (viewer === "spectator" || viewer.length === 0) {
    return null;
  }
  return {
    seats: SEAT_NUMBERS.filter((seat) => viewer.includes(seat)).map((seat) => ({
      seat,
      actions: legalActions(state, seat),
    })),
  };
}

function deadlineView({ nextDeadline }: TableState): DeadlineView | null {
  if (nextDeadline === null || nextDeadline.timer === "idle") {
    return null;
  }
  return { timer: nextDeadline.timer, at: nextDeadline.at };
}

/** What one viewer sees: never the hole card before its reveal, nor the shoe's order. */
export function viewFor(state: TableState, viewer: Viewer): TableView {
  return {
    seq: state.seq,
    rules: state.rules,
    phase: state.phase,
    seats: seatsView(state),
    round: state.round && roundView(state.round),
    lastRound: state.lastRound,
    lastRoundEndedAt: state.lastRoundEndedAt ?? null,
    shoe: {
      remaining: state.shoe.cards.length - state.shoe.dealt,
      cutCardReached: state.shoe.cutCardReached,
    },
    deadline: deadlineView(state),
    you: youView(state, viewer),
  };
}

/** Hides a face-down card and leaves out a round's record. Every other event is public as it is. */
export function redactEvent(event: TableEvent): ClientEvent {
  if (event.type === "roundEnded") {
    const { type, seq, summary, endedAt } = event;
    return { type, seq, summary, endedAt };
  }
  return event.type === "cardDealt" && event.faceDown
    ? { ...event, card: HIDDEN_CARD }
    : event;
}
