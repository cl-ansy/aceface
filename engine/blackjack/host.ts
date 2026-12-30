import { isBroke } from "../markers.ts";
import type { Shuffle } from "../shoe.ts";
import type { None, StaleField } from "../storedField.ts";
import type { RoundResult, WalletChange } from "../tableGame.ts";
import type { TableEvent } from "./events.ts";
import type { PlayerAction, TableIntent } from "./intents.ts";
import { BLACKJACK_TOTAL, handValue, isTwoCardTwentyOne } from "./hand.ts";
import { reduce } from "./reducer.ts";
import type { ReduceResult } from "./reducer.ts";
import { SEAT_NUMBERS } from "./rules.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { createTable } from "./state.ts";
import type {
  Hand,
  HandResult,
  Round,
  RoundRecord,
  RoundSummary,
  Seat,
  TableState,
} from "./state.ts";
import { insuranceStakeCents } from "./stats.ts";
import type { StoredRound, StoredTable } from "./storedTable.ts";

/**
 * The seats one player can hold at a table. The view and the messages take any
 * number, but a buy-in takes the whole wallet, so raising this alone still gets
 * a second sit refused with `balanceTooLow`.
 */
export const MAX_SEATS_PER_PLAYER = 1;

/** Why a host refuses a player before asking the reducer, which doesn't know who holds a seat or what's in a wallet. */
export type HostRejectReason = "seatLimit" | "balanceTooLow";

type Settled = {
  readonly state: TableState;
  readonly events: ReadonlyArray<TableEvent>;
};

/** Answers every shuffle the table is waiting on, as a new table is before anyone can join. */
export function answerShuffles(
  start: TableState,
  now: number,
  shuffle: Shuffle,
): Settled {
  let state = start;
  const events: Array<TableEvent> = [];
  while (state.pendingShuffle !== null) {
    const result = reduce(
      state,
      { type: "shuffle", order: shuffle(state.pendingShuffle) },
      now,
    );
    if (result.kind === "rejected") {
      throw new Error(`The host's shuffle was refused: ${result.reason}`);
    }
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

/** A new table with its first shoe in, so players can join. */
export function openTable(
  rules: TableRules,
  now: number,
  shuffle: Shuffle,
): TableState {
  return answerShuffles(createTable(rules), now, shuffle).state;
}

/**
 * Fails the typecheck with the path of any stored field the engine no longer
 * has. `withTimeLimits` can't: a spread carries an old name along unnoticed.
 * The paths left out are the ones it converts.
 */
export type StaleStoredField = None<
  Exclude<
    StaleField<StoredTable, TableState>,
    "round.record.decisions.best" | `seats.${SeatNumber}.balanceCents`
  >
>;

/** Decisions were stored with basic strategy's pick as `best` before it was `basic`. */
function withBasicPicks({ record, ...round }: StoredRound): Round {
  if (!record) {
    return round;
  }
  return {
    ...round,
    record: {
      ...record,
      decisions: record.decisions.map((decision) =>
        "basic" in decision
          ? decision
          : { hand: decision.hand, move: decision.move, basic: decision.best },
      ),
    },
  };
}

/** Each seat held its own balance before `balances`. A join's seq is never negative, so these ids stay theirs. */
function withBalances(
  stored: StoredTable,
): Pick<TableState, "seats" | "balances"> {
  if ("balances" in stored) {
    return { seats: stored.seats, balances: stored.balances };
  }
  const seats: Partial<Record<SeatNumber, Seat>> = {};
  const balances: Record<number, number> = {};
  for (const seat of SEAT_NUMBERS) {
    const seatState = stored.seats[seat];
    if (seatState) {
      const { balanceCents, ...rest } = seatState;
      seats[seat] = { ...rest, balanceId: -seat };
      balances[-seat] = balanceCents;
    }
  }
  return { seats, balances };
}

/**
 * A stored table with its config's time limits, and the config's value for any
 * rule it was stored without. The other rules stay as they are, since a round
 * and a shoe can be in play under them, and so does a deadline already set.
 * Fields stored under an old name or in an old place get their new one.
 */
export function withTimeLimits(
  stored: StoredTable,
  rules: TableRules,
): TableState {
  return {
    ...stored,
    ...withBalances(stored),
    round: stored.round && withBasicPicks(stored.round),
    rules: {
      ...rules,
      ...stored.rules,
      bettingWindowMs: rules.bettingWindowMs,
      insuranceWindowMs: rules.insuranceWindowMs,
      turnTimeoutMs: rules.turnTimeoutMs,
    },
  };
}

/**
 * Runs an intent and answers the shuffles it leads to, so the state it returns is never waiting on the host.
 * A stale timer returns the same state object: compare that, not the events, since an insurance answer can emit none.
 */
export function applyIntent(
  state: TableState,
  intent: TableIntent,
  now: number,
  shuffle: Shuffle,
): ReduceResult {
  const result = reduce(state, intent, now);
  if (result.kind === "rejected") {
    return result;
  }
  const settled = answerShuffles(result.state, now, shuffle);
  return {
    kind: "applied",
    state: settled.state,
    events: [...result.events, ...settled.events],
  };
}

/**
 * Whether an action was meant for an earlier decision than the one it would
 * answer now, going by the seq of the view it was sent from. Only what opened
 * the decision counts, so nothing other players do makes an action late.
 */
export function isLate(
  { nextDeadline, bettingSeq }: TableState,
  { type }: PlayerAction,
  seq: number,
): boolean {
  switch (type) {
    case "hit":
    case "stand":
    case "double":
    case "split":
    case "surrender":
      return nextDeadline?.timer === "turn" && seq < nextDeadline.id;
    case "insurance":
    case "evenMoney":
      return nextDeadline?.timer === "insurance" && seq < nextDeadline.id;
    case "bet":
    case "withdrawBet":
    case "sitOut":
      return bettingSeq !== undefined && seq < bettingSeq;
    case "leave":
      return false;
  }
}

/** Why a player can't sit down, or null when only the reducer's `join` is left to refuse the seat. */
export function sitRejection(
  rules: TableRules,
  heldSeats: ReadonlyArray<SeatNumber>,
  walletCents: number,
): HostRejectReason | null {
  if (heldSeats.length >= MAX_SEATS_PER_PLAYER) {
    return "seatLimit";
  }
  return isBroke(walletCents, rules) ? "balanceTooLow" : null;
}

/** What an event moves between a seat and a wallet, or null when the money stays at the table. */
export function walletChange(
  event: TableEvent,
): WalletChange<SeatNumber> | null {
  switch (event.type) {
    case "seatJoined":
      return { kind: "buyIn", seat: event.seat, cents: -event.balanceCents };
    case "seatLeft":
    case "seatReleased":
      return { kind: "cashOut", seat: event.seat, cents: event.balanceCents };
    case "handSettled":
    case "insuranceSettled":
      return event.balanceCents === null
        ? { kind: "settlement", seat: event.seat, cents: event.creditCents }
        : null;
    case "seatCredited":
    case "betPlaced":
    case "betWithdrawn":
    case "satOut":
    case "betsLocked":
    case "cardDealt":
    case "holeCardRevealed":
    case "insuranceOffered":
    case "insuranceClosed":
    case "dealerPeeked":
    case "turnStarted":
    case "handSplit":
    case "handDoubled":
    case "handSurrendered":
    case "handStood":
    case "handBusted":
    case "roundEnded":
    case "cutCardReached":
    case "shuffleNeeded":
    case "shoeShuffled":
      return null;
  }
}

/** The dealer's hand in a word: `blackjack`, `bust` or its total. */
function dealerOutcome(dealer: Hand): string {
  if (isTwoCardTwentyOne(dealer)) {
    return "blackjack";
  }
  const { total } = handValue(dealer);
  return total > BLACKJACK_TOTAL ? "bust" : String(total);
}

/** What `save_round` in `db/migrations/0010_player_stats.sql` reads of a hand. */
type HandRow = {
  readonly seat: SeatNumber;
  readonly hand: number;
  readonly betCents: number;
  readonly netCents: number;
  readonly result: HandResult;
  readonly isDoubled: boolean;
  readonly isNatural: boolean;
  /** A letter for each decision, and basic strategy's pick for each. */
  readonly moves: string;
  readonly basicMoves: string;
};

function handRows(
  { hands }: RoundSummary,
  { decisions }: RoundRecord,
): ReadonlyArray<HandRow> {
  return hands.map(
    ({ seat, hand, betCents, netCents, result, doubled, natural }) => {
      const made = decisions.filter((decision) => decision.hand === hand);
      return {
        seat,
        hand,
        betCents,
        netCents,
        result,
        isDoubled: doubled,
        isNatural: natural,
        moves: made.map(({ move }) => move).join(""),
        basicMoves: made.map(({ basic }) => basic).join(""),
      };
    },
  );
}

/** The round an event ended, with what each seat bet on hands and insurance and what that came to. */
export function roundResult(
  event: TableEvent,
): RoundResult<SeatNumber, HandRow> | null {
  if (event.type !== "roundEnded") {
    return null;
  }
  const { summary, record } = event;
  const bets = [
    ...summary.hands,
    ...summary.insurance.map(({ seat, netCents }) => ({
      seat,
      betCents: insuranceStakeCents(netCents),
      netCents,
    })),
  ];
  const totals = new Map<
    SeatNumber,
    { readonly wageredCents: number; readonly netCents: number }
  >();
  for (const { seat, betCents, netCents } of bets) {
    const total = totals.get(seat);
    totals.set(seat, {
      wageredCents: (total?.wageredCents ?? 0) + betCents,
      netCents: (total?.netCents ?? 0) + netCents,
    });
  }
  return {
    summary,
    outcome: dealerOutcome(summary.dealer),
    seats: Array.from(totals, ([seat, total]) => ({ seat, ...total })),
    hands: record === null ? [] : handRows(summary, record),
    shoe: record && {
      cardsLeft: record.cardsLeft,
      hiLoCount: record.hiLoCount,
    },
  };
}
