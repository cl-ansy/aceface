import { DECK } from "../cards.ts";
import type { CardName } from "../cards.ts";
import type { SeatNumber, TableRules } from "./rules.ts";

export type Hand = ReadonlyArray<CardName>;

export type TimerName = "idle" | "betting" | "insurance" | "turn";

type Deadline = {
  /** The seq of the event that started it. */
  readonly id: number;
  readonly timer: TimerName;
  readonly at: number;
};

export type Seat = {
  /** The player's balance in `balances`. */
  readonly balanceId: number;
  /** The bet placed in the open betting window, already out of the balance. */
  readonly betCents: number | null;
  readonly satOut: boolean;
  readonly missedWindows: number;
};

export const HAND_RESULTS = [
  "blackjack",
  "win",
  "push",
  "lose",
  "bust",
  "surrender",
  "evenMoney",
] as const;

export type HandResult = (typeof HAND_RESULTS)[number];

export type HandStatus =
  | "waiting"
  | "acting"
  | "stood"
  | "busted"
  | "surrendered"
  | "natural"
  | "evenMoney";

export type Settlement = {
  readonly result: HandResult;
  readonly netCents: number;
};

export type PlayerHand = {
  /** Stable within the round. A split hand gets the next id. */
  readonly id: number;
  readonly seat: SeatNumber;
  readonly cards: Hand;
  /** A doubled hand holds the doubled amount. */
  readonly betCents: number;
  readonly fromSplit: boolean;
  readonly doubled: boolean;
  /** A hit or double waiting on its card, which a mid-round shuffle can delay. */
  readonly drawPending: boolean;
  readonly status: HandStatus;
  readonly settlement: Settlement | null;
};

type InsuranceAnswer = "pending" | "taken" | "declined";

export type InsuranceOffer =
  | {
      readonly seat: SeatNumber;
      readonly kind: "insurance";
      readonly amountCents: number;
      readonly answer: InsuranceAnswer;
      /** Paid or lost, once the round settles. */
      readonly settled: boolean;
    }
  | {
      readonly seat: SeatNumber;
      readonly kind: "evenMoney";
      readonly answer: InsuranceAnswer;
    };

export type HandRef = { readonly seat: SeatNumber; readonly hand: number };

export type RoundSummary = {
  readonly dealer: Hand;
  readonly hands: ReadonlyArray<
    HandRef & {
      readonly cards: Hand;
      /** What the hand played for in the end, a doubled hand's doubled amount. */
      readonly betCents: number;
      readonly doubled: boolean;
      /** A two-card 21 dealt before any split, whatever it settled as. */
      readonly natural: boolean;
      readonly result: HandResult;
      readonly netCents: number;
    }
  >;
  readonly insurance: ReadonlyArray<{
    readonly seat: SeatNumber;
    readonly netCents: number;
  }>;
  /** Seats whose player left mid-round, so their hands aren't the seat's new player's. */
  readonly departedSeats: ReadonlyArray<SeatNumber>;
};

/**
 * A decision on a hand. H hit, S stand, D double, P split, R surrender, I took
 * insurance, E took even money, N took neither.
 */
export type MoveLetter = "H" | "S" | "D" | "P" | "R" | "I" | "E" | "N";

/** What the host keeps of a round beside its result. It never goes to a client. */
export type RoundRecord = {
  /** As bets locked, like the count. */
  readonly cardsLeft: number;
  readonly hiLoCount: number;
  /** In the order they were made. A hand that stands by itself has none. */
  readonly decisions: ReadonlyArray<{
    readonly hand: number;
    readonly move: MoveLetter;
    /** Basic strategy's pick of what the player could do. */
    readonly basic: MoveLetter;
  }>;
  /** What the player a seat's hands belong to had when they left it. */
  readonly departedBalances: Readonly<Partial<Record<SeatNumber, number>>>;
};

/** The dealer's second card, dealt face down. */
export const HOLE_CARD_INDEX = 1;

export type Round = {
  readonly dealer: Hand;
  readonly holeCardRevealed: boolean;
  /** Play order: seat order, each split hand right after its source. */
  readonly hands: ReadonlyArray<PlayerHand>;
  readonly insurance: ReadonlyArray<InsuranceOffer>;
  /** Seats whose player left mid-round. Their hands settle to the wallet. */
  readonly departedSeats: ReadonlyArray<SeatNumber>;
  /** Cards the last round left on the felt, which clear before the deal. */
  readonly clearedCards: number;
  /**
   * When the deal has landed and the round's hands and offers can be acted
   * on. Null until the round's first window.
   */
  readonly opensAt: number | null;
  /** Missing on a round stored before this was kept. */
  readonly record?: RoundRecord;
};

/**
 * `dealing` and `dealerPlay` only last while a mid-round shuffle is pending,
 * since the reducer runs both through in the call that starts them.
 */
export type Phase =
  "waiting" | "betting" | "dealing" | "insurance" | "playing" | "dealerPlay";

type Shoe = {
  readonly cards: Hand;
  readonly dealt: number;
  readonly cutCardAt: number;
  readonly cutCardReached: boolean;
  /** Cards from earlier rounds of this shoe, for a mid-round shuffle. */
  readonly discards: Hand;
};

export type TableState = {
  readonly rules: TableRules;
  /** The last event's seq. */
  readonly seq: number;
  readonly phase: Phase;
  readonly seats: Readonly<Partial<Record<SeatNumber, Seat>>>;
  /**
   * What each table session has beside its bets, in cents by balance id: the
   * seq of its `seatJoined`, or its seat number negated on a table stored
   * before balances left the seats. Ids stay inside the engine.
   */
  readonly balances: Readonly<Record<number, number>>;
  readonly shoe: Shoe;
  /** Cards the host must shuffle and send back as a `shuffle` intent. */
  readonly pendingShuffle: Hand | null;
  readonly round: Round | null;
  /** The last settled round, kept so a view can show it until the next bets lock. */
  readonly lastRound: RoundSummary | null;
  /**
   * When `lastRound` ended. Missing while there's no last round, and on a
   * table stored before this was kept.
   */
  readonly lastRoundEndedAt?: number;
  readonly nextDeadline: Deadline | null;
  /**
   * The table's seq when betting last opened, by a round ending or a window
   * closing with no bets. Missing until then, and on a table stored before
   * this was kept.
   */
  readonly bettingSeq?: number;
};

export function balanceOf(
  { balances }: Pick<TableState, "balances">,
  { balanceId }: Pick<Seat, "balanceId">,
): number {
  const balanceCents = balances[balanceId];
  if (balanceCents === undefined) {
    throw new Error(`There's no balance ${balanceId}`);
  }
  return balanceCents;
}

export function fullShoe(deckCount: number): Array<CardName> {
  return Array.from({ length: deckCount }, () => DECK).flat();
}

export function cutCardPosition(rules: TableRules): number {
  return Math.floor(rules.penetration * DECK.length * rules.deckCount);
}

export function createTable(rules: TableRules): TableState {
  return {
    rules,
    seq: 0,
    phase: "waiting",
    seats: {},
    balances: {},
    shoe: {
      cards: [],
      dealt: 0,
      cutCardAt: cutCardPosition(rules),
      cutCardReached: false,
      discards: [],
    },
    pendingShuffle: fullShoe(rules.deckCount),
    round: null,
    lastRound: null,
    nextDeadline: null,
  };
}
