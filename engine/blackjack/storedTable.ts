type StoredSeatNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

type StoredSuit = "H" | "S" | "C" | "D";

type StoredRank =
  "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "T" | "J" | "Q" | "K" | "A";

type StoredCards = ReadonlyArray<`${StoredSuit}${StoredRank}`>;

type StoredHandResult =
  "blackjack" | "win" | "push" | "lose" | "bust" | "surrender" | "evenMoney";

type StoredInsuranceAnswer = "pending" | "taken" | "declined";

type StoredRules = {
  readonly deckCount: 1 | 2 | 4 | 6 | 8;
  readonly penetration: number;
  readonly dealerHitsSoft17: boolean;
  readonly doubleOn: "anyTwo" | "nineToEleven" | "tenToEleven";
  readonly doubleAfterSplit: boolean;
  readonly maxSplitHands: 2 | 3;
  readonly resplitAces: boolean;
  readonly hitSplitAces: boolean;
  readonly surrender: "none" | "late";
  readonly minBetCents: number;
  readonly maxBetCents: number | null;
  readonly bettingWindowMs: number;
  readonly insuranceWindowMs: number;
  readonly turnTimeoutMs: number;
};

type StoredSeat = {
  readonly balanceCents: number;
  readonly betCents: number | null;
  readonly satOut: boolean;
  readonly missedWindows: number;
};

type StoredHand = {
  readonly id: number;
  readonly seat: StoredSeatNumber;
  readonly cards: StoredCards;
  readonly betCents: number;
  readonly fromSplit: boolean;
  readonly doubled: boolean;
  readonly drawPending: boolean;
  readonly status:
    | "waiting"
    | "acting"
    | "stood"
    | "busted"
    | "surrendered"
    | "natural"
    | "evenMoney";
  readonly settlement: {
    readonly result: StoredHandResult;
    readonly netCents: number;
  } | null;
};

type StoredInsuranceOffer =
  | {
      readonly seat: StoredSeatNumber;
      readonly kind: "insurance";
      readonly amountCents: number;
      readonly answer: StoredInsuranceAnswer;
      readonly settled: boolean;
    }
  | {
      readonly seat: StoredSeatNumber;
      readonly kind: "evenMoney";
      readonly answer: StoredInsuranceAnswer;
    };

type StoredMoveLetter = "H" | "S" | "D" | "P" | "R" | "I" | "E" | "N";

type StoredDecision = {
  readonly hand: number;
  readonly move: StoredMoveLetter;
} & (
  { readonly best: StoredMoveLetter } | { readonly basic: StoredMoveLetter }
);

type StoredRoundRecord = {
  readonly cardsLeft: number;
  readonly hiLoCount: number;
  readonly decisions: ReadonlyArray<StoredDecision>;
  readonly departedBalances: Readonly<
    Partial<Record<StoredSeatNumber, number>>
  >;
};

export type StoredRound = {
  readonly dealer: StoredCards;
  readonly holeCardRevealed: boolean;
  readonly hands: ReadonlyArray<StoredHand>;
  readonly insurance: ReadonlyArray<StoredInsuranceOffer>;
  readonly departedSeats: ReadonlyArray<StoredSeatNumber>;
  readonly clearedCards: number;
  readonly opensAt: number | null;
  readonly record?: StoredRoundRecord;
};

type StoredRoundSummary = {
  readonly dealer: StoredCards;
  readonly hands: ReadonlyArray<{
    readonly seat: StoredSeatNumber;
    readonly hand: number;
    readonly cards: StoredCards;
    readonly betCents: number;
    readonly doubled: boolean;
    readonly natural: boolean;
    readonly result: StoredHandResult;
    readonly netCents: number;
  }>;
  readonly insurance: ReadonlyArray<{
    readonly seat: StoredSeatNumber;
    readonly netCents: number;
  }>;
  readonly departedSeats: ReadonlyArray<StoredSeatNumber>;
};

/** Stored while each seat held its own balance. */
type StoredTableWithSeatBalances = {
  readonly rules: StoredRules;
  readonly seq: number;
  readonly phase:
    "waiting" | "betting" | "dealing" | "insurance" | "playing" | "dealerPlay";
  readonly seats: Readonly<Partial<Record<StoredSeatNumber, StoredSeat>>>;
  readonly shoe: {
    readonly cards: StoredCards;
    readonly dealt: number;
    readonly cutCardAt: number;
    readonly cutCardReached: boolean;
    readonly discards: StoredCards;
  };
  readonly pendingShuffle: StoredCards | null;
  readonly round: StoredRound | null;
  readonly lastRound: StoredRoundSummary | null;
  readonly nextDeadline: {
    readonly id: number;
    readonly timer: "idle" | "betting" | "insurance" | "turn";
    readonly at: number;
  } | null;
  readonly bettingSeq?: number;
  readonly lastRoundEndedAt?: number;
};

type StoredSeatWithBalanceId = {
  readonly balanceId: number;
  readonly betCents: number | null;
  readonly satOut: boolean;
  readonly missedWindows: number;
};

type StoredTableWithBalances = Omit<StoredTableWithSeatBalances, "seats"> & {
  readonly seats: Readonly<
    Partial<Record<StoredSeatNumber, StoredSeatWithBalanceId>>
  >;
  readonly balances: Readonly<Record<number, number>>;
};

/**
 * The tables already in storage, written out by hand so a change to
 * `TableState` that wouldn't load them fails the typecheck. It only grows, and
 * is never edited to fit a rename, which `StaleStoredField` in `host.ts` catches.
 */
export type StoredTable = StoredTableWithSeatBalances | StoredTableWithBalances;
