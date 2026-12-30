import type { TableEvent, TableEventBody } from "./events.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { balanceOf } from "./state.ts";
import type { Seat, TableState } from "./state.ts";

export type Draft<T> =
  T extends ReadonlyArray<infer Item>
    ? Array<Draft<Item>>
    : T extends object
      ? { -readonly [Key in keyof T]: Draft<T[Key]> }
      : T;

/** The rules stay read-only, since `draftOf` shares them with the input state. */
export type DraftState = Omit<Draft<TableState>, "rules"> & {
  readonly rules: TableRules;
};

export type DraftRound = NonNullable<DraftState["round"]>;

export type DraftRecord = NonNullable<DraftRound["record"]>;

export type DraftHand = DraftRound["hands"][number];

export type Context = {
  readonly state: DraftState;
  readonly events: Array<TableEvent>;
  readonly now: number;
};

/** A copy the reducer may write to, sharing the rules. */
function draftOf(state: TableState): DraftState {
  const { seats, shoe, pendingShuffle, round, lastRound, nextDeadline } = state;
  return {
    ...state,
    seats: Object.fromEntries(
      Object.entries(seats).map(([seat, seatState]) => [
        seat,
        { ...seatState },
      ]),
    ),
    balances: { ...state.balances },
    shoe: { ...shoe, cards: [...shoe.cards], discards: [...shoe.discards] },
    pendingShuffle: pendingShuffle && [...pendingShuffle],
    round: round && {
      ...round,
      dealer: [...round.dealer],
      hands: round.hands.map((hand) => ({
        ...hand,
        cards: [...hand.cards],
        settlement: hand.settlement && { ...hand.settlement },
      })),
      insurance: round.insurance.map((offer) => ({ ...offer })),
      departedSeats: [...round.departedSeats],
      record: round.record && {
        ...round.record,
        decisions: round.record.decisions.map((decision) => ({ ...decision })),
        departedBalances: { ...round.record.departedBalances },
      },
    },
    lastRound: lastRound && {
      dealer: [...lastRound.dealer],
      hands: lastRound.hands.map((hand) => ({
        ...hand,
        cards: [...hand.cards],
      })),
      insurance: lastRound.insurance.map((entry) => ({ ...entry })),
      departedSeats: [...lastRound.departedSeats],
    },
    nextDeadline: nextDeadline && { ...nextDeadline },
  };
}

export function createContext(state: TableState, now: number): Context {
  return { state: draftOf(state), events: [], now };
}

/** Adds to a seated player's balance, or takes from it, and returns the new one. */
export function addToBalance(
  state: DraftState,
  seatState: Seat,
  cents: number,
): number {
  const balanceCents = balanceOf(state, seatState) + cents;
  state.balances[seatState.balanceId] = balanceCents;
  return balanceCents;
}

/** Removes a player from their seat, and returns the balance they go with. */
export function vacateSeat(state: DraftState, seat: SeatNumber): number {
  const seatState = state.seats[seat];
  if (!seatState) {
    throw new Error(`Seat ${seat} is empty`);
  }
  const balanceCents = balanceOf(state, seatState);
  delete state.seats[seat];
  delete state.balances[seatState.balanceId];
  return balanceCents;
}

export function emit(context: Context, body: TableEventBody): number {
  context.state.seq += 1;
  context.events.push({ ...body, seq: context.state.seq });
  return context.state.seq;
}
