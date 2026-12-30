type StoredSeatNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

type StoredPocket =
  | "0"
  | "00"
  | "1"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "11"
  | "12"
  | "13"
  | "14"
  | "15"
  | "16"
  | "17"
  | "18"
  | "19"
  | "20"
  | "21"
  | "22"
  | "23"
  | "24"
  | "25"
  | "26"
  | "27"
  | "28"
  | "29"
  | "30"
  | "31"
  | "32"
  | "33"
  | "34"
  | "35"
  | "36";

/** By spot id, which the type can't check. `storedTable.test.ts` pays every one. */
type StoredBets = Readonly<Record<string, number>>;

type StoredRules = {
  readonly minBetCents: number;
  readonly maxBetCents: number | null;
  readonly bettingWindowMs: number;
};

type StoredSeat = {
  readonly balanceCents: number;
  readonly bets: StoredBets;
  readonly isReady: boolean;
  readonly missedWindows: number;
  readonly lastBets: StoredBets;
};

type StoredRoundSummary = {
  readonly pocket: StoredPocket;
  readonly seats: ReadonlyArray<{
    readonly seat: StoredSeatNumber;
    readonly bets: StoredBets;
    readonly netCents: number;
  }>;
};

/** Stored while each seat held its own balance. */
type StoredTableWithSeatBalances = {
  readonly rules: StoredRules;
  readonly seq: number;
  readonly phase: "waiting" | "betting";
  readonly seats: Readonly<Partial<Record<StoredSeatNumber, StoredSeat>>>;
  readonly round: null;
  readonly lastRound: StoredRoundSummary | null;
  readonly pastPockets?: ReadonlyArray<StoredPocket>;
  readonly nextDeadline: {
    readonly id: number;
    readonly timer: "idle" | "betting";
    readonly at: number;
  } | null;
  readonly bettingSeq: number;
  readonly ballLandsAt: number | null;
};

type StoredSeatWithBalanceId = {
  readonly balanceId: number;
  readonly bets: StoredBets;
  readonly isReady: boolean;
  readonly missedWindows: number;
  readonly lastBets: StoredBets;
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
