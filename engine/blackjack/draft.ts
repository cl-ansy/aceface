import type { TableEvent, TableEventBody } from "./events.ts";
import type { TableRules } from "./rules.ts";
import type { TableState } from "./state.ts";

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

export function emit(context: Context, body: TableEventBody): number {
  context.state.seq += 1;
  context.events.push({ ...body, seq: context.state.seq });
  return context.state.seq;
}
