import type { SeatNumber, TableRules } from "./rules.ts";
import type { Pocket } from "./wheel.ts";

export const MAX_PAST_POCKETS = 100;

/** Cents by spot id. A spot with nothing on it is left out. */
export type Bets = Readonly<Record<string, number>>;

export type RoundSummary = {
  readonly pocket: Pocket;
  /** Each seat that bet, in seat order. */
  readonly seats: ReadonlyArray<{
    readonly seat: SeatNumber;
    readonly bets: Bets;
    readonly netCents: number;
  }>;
};

export type Seat = {
  /** The player's balance in `balances`. */
  readonly balanceId: number;
  /** The bets down in the open window, already out of the balance. */
  readonly bets: Bets;
  /** Whether the player is done betting for this spin. */
  readonly isReady: boolean;
  readonly missedWindows: number;
  /** What the player last had down as bets locked, to bet again. */
  readonly lastBets: Bets;
};

export type Phase = "waiting" | "betting";

export type TimerName = "idle" | "betting";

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
  /** Always null: a round is over in the update that locks its bets. */
  readonly round: null;
  readonly lastRound: RoundSummary | null;
  /** Where the ball landed in the last `MAX_PAST_POCKETS` spins, newest first. */
  readonly pastPockets: ReadonlyArray<Pocket>;
  readonly nextDeadline: {
    /** The seq of the event that started it. */
    readonly id: number;
    readonly timer: TimerName;
    readonly at: number;
  } | null;
  /** The table's seq when the last window closed, or 0 before any has. */
  readonly bettingSeq: number;
  /** When the last spin's ball lands on screen, or null before any spin. */
  readonly ballLandsAt: number | null;
};

export function createTable(rules: TableRules): TableState {
  return {
    rules,
    seq: 0,
    phase: "waiting",
    seats: {},
    balances: {},
    round: null,
    lastRound: null,
    pastPockets: [],
    nextDeadline: null,
    bettingSeq: 0,
    ballLandsAt: null,
  };
}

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

export function withPastPocket(
  pastPockets: ReadonlyArray<Pocket>,
  pocket: Pocket,
): ReadonlyArray<Pocket> {
  return [pocket, ...pastPockets].slice(0, MAX_PAST_POCKETS);
}

export function stakeCents(bets: Bets): number {
  return Object.values(bets).reduce((sum, amount) => sum + amount, 0);
}

export function hasBets(bets: Bets): boolean {
  return Object.keys(bets).length > 0;
}
