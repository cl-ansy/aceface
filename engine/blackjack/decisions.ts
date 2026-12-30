import type { DraftHand, DraftRecord, DraftState } from "./draft.ts";
import type { PlayerAction } from "./intents.ts";
import { legalActions } from "./reducer.ts";
import type { LegalAction } from "./reducer.ts";
import type { SeatNumber } from "./rules.ts";
import type { InsuranceOffer, MoveLetter, TableState } from "./state.ts";
import { basicAction } from "./strategy.ts";
import type { PlayMove } from "./strategy.ts";

/** For the player `withPlayerBack` puts back. No seat at a table has this id. */
const RETURNED_BALANCE_ID = 0;

function moveLetter(action: PlayerAction): MoveLetter {
  switch (action.type) {
    case "hit":
      return "H";
    case "stand":
      return "S";
    case "double":
      return "D";
    case "split":
      return "P";
    case "surrender":
      return "R";
    case "insurance":
      return action.take ? "I" : "N";
    case "evenMoney":
      return action.take ? "E" : "N";
    case "bet":
    case "withdrawBet":
    case "sitOut":
    case "leave":
      throw new Error(`A ${action.type} isn't a decision on a hand`);
  }
}

function basicLetter(
  table: TableState,
  seat: SeatNumber,
  actions: ReadonlyArray<LegalAction>,
): MoveLetter {
  const basic = basicAction(table, seat, actions);
  if (basic === null) {
    throw new Error(`Seat ${seat} has a decision with no basic strategy move`);
  }
  return moveLetter(basic);
}

/** Call it before the move changes `table`, or basic strategy's pick is for what came after. */
export function recordMove(
  record: DraftRecord,
  table: TableState,
  hand: DraftHand,
  move: PlayMove,
): void {
  record.decisions.push({
    hand: hand.id,
    move: moveLetter({ type: move }),
    basic: basicLetter(table, hand.seat, legalActions(table, hand.seat)),
  });
}

/** An answer to an offer, or `take: false` for one nobody answered. */
export function recordAnswer(
  state: DraftState,
  { seat, kind }: InsuranceOffer,
  take: boolean,
): void {
  const { round } = state;
  if (!round?.record) {
    return;
  }
  const hand = round.hands.find((candidate) => candidate.seat === seat);
  if (!hand) {
    throw new Error(`Seat ${seat} has an offer but no hand`);
  }
  round.record.decisions.push({
    hand: hand.id,
    move: moveLetter({ type: kind, take }),
    basic: basicLetter(state, seat, [kind]),
  });
}

/**
 * The table as it would be on this seat's turn had its player stayed. Someone
 * else can be in the seat by now, so the balance is what the player left with.
 */
export function withPlayerBack(
  state: DraftState,
  record: DraftRecord,
  seat: SeatNumber,
): TableState {
  const balanceCents = record.departedBalances[seat];
  if (state.round === null || balanceCents === undefined) {
    throw new Error(`Seat ${seat}'s player left with no balance recorded`);
  }
  return {
    ...state,
    seats: {
      ...state.seats,
      [seat]: {
        balanceId: RETURNED_BALANCE_ID,
        betCents: null,
        satOut: false,
        missedWindows: 0,
      },
    },
    balances: { ...state.balances, [RETURNED_BALANCE_ID]: balanceCents },
    round: {
      ...state.round,
      departedSeats: state.round.departedSeats.filter(
        (departed) => departed !== seat,
      ),
    },
    nextDeadline: { id: state.seq, timer: "turn", at: 0 },
  };
}
