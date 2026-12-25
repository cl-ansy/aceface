import {
  applyBet,
  applyCredit,
  applyJoin,
  applyLeaveBeforeLock,
  applySitOut,
  applyWithdrawBet,
  betRejection,
  closeBetting,
  creditRejection,
  joinRejection,
  sitOutRejection,
  withdrawBetRejection,
} from "./betting.ts";
import { createContext } from "./draft.ts";
import type { Context } from "./draft.ts";
import type { TableEvent } from "./events.ts";
import {
  answerRejection,
  applyEvenMoney,
  applyInsurance,
  declineUnanswered,
} from "./insurance.ts";
import type {
  PlayerActionType,
  RejectReason,
  SeatedAction,
  TableIntent,
} from "./intents.ts";
import type { SeatNumber } from "./rules.ts";
import {
  applyDouble,
  applyHit,
  applyLeaveDuringRound,
  applySplit,
  applyStand,
  applySurrender,
  doubleRejection,
  hitRejection,
  splitRejection,
  surrenderRejection,
  turnRejection,
} from "./play.ts";
import { advanceRound } from "./round.ts";
import { applyShuffle, shuffleRejection } from "./shoe.ts";
import type { TableState, TimerName } from "./state.ts";
import { releaseIdleSeats } from "./waiting.ts";

export type ReduceResult =
  | {
      readonly kind: "applied";
      readonly state: TableState;
      readonly events: ReadonlyArray<TableEvent>;
    }
  | { readonly kind: "rejected"; readonly reason: RejectReason };

function leaveRejection(
  state: TableState,
  seat: SeatNumber,
): RejectReason | null {
  return state.seats[seat] ? null : "notSeated";
}

export function rejection(
  state: TableState,
  intent: TableIntent,
): RejectReason | null {
  switch (intent.type) {
    case "join":
      return joinRejection(state, intent.seat);
    case "credit":
      return creditRejection(state, intent.seat);
    case "bet":
      return betRejection(state, intent.seat, intent.amountCents);
    case "withdrawBet":
      return withdrawBetRejection(state, intent.seat);
    case "sitOut":
      return sitOutRejection(state, intent.seat);
    case "leave":
      return leaveRejection(state, intent.seat);
    case "shuffle":
      return shuffleRejection(state);
    case "timerExpired":
      return null;
    case "hit":
      return hitRejection(state, intent.seat);
    case "stand":
      return turnRejection(state, intent.seat);
    case "insurance":
    case "evenMoney":
      return answerRejection(state, intent.seat, intent.type);
    case "double":
      return doubleRejection(state, intent.seat);
    case "surrender":
      return surrenderRejection(state, intent.seat);
    case "split":
      return splitRejection(state, intent.seat);
  }
}

/** Every action but `bet`, which takes an amount the view's limits cover. */
export type LegalAction = Exclude<PlayerActionType, "bet">;

const LEGAL_ACTION_ORDER = [
  "withdrawBet",
  "sitOut",
  "insurance",
  "evenMoney",
  "hit",
  "stand",
  "double",
  "split",
  "surrender",
  "leave",
] as const satisfies ReadonlyArray<LegalAction>;

// Fails the typecheck, naming it, when the list above misses one.
type _Unlisted<
  Missing extends never = Exclude<
    LegalAction,
    (typeof LEGAL_ACTION_ORDER)[number]
  >,
> = Missing;

function seatedAction(type: LegalAction, seat: SeatNumber): SeatedAction {
  switch (type) {
    case "insurance":
    case "evenMoney":
      return { type, seat, take: true };
    case "withdrawBet":
    case "sitOut":
    case "leave":
    case "hit":
    case "stand":
    case "double":
    case "split":
    case "surrender":
      return { type, seat };
  }
}

/**
 * The actions the reducer would accept from this seat now, or once the
 * round's `opensAt` has passed.
 */
export function legalActions(
  state: TableState,
  seat: SeatNumber,
): ReadonlyArray<LegalAction> {
  return LEGAL_ACTION_ORDER.filter(
    (type) => rejection(state, seatedAction(type, seat)) === null,
  );
}

function applyTimer(context: Context, timer: TimerName): void {
  switch (timer) {
    case "idle":
      releaseIdleSeats(context);
      return;
    case "betting":
      closeBetting(context);
      return;
    case "turn":
      applyStand(context);
      return;
    case "insurance":
      declineUnanswered(context);
      return;
  }
}

function apply(context: Context, intent: TableIntent): void {
  switch (intent.type) {
    case "join":
      applyJoin(context, intent.seat, intent.balanceCents);
      return;
    case "credit":
      applyCredit(context, intent.seat, intent.amountCents);
      return;
    case "bet":
      applyBet(context, intent.seat, intent.amountCents);
      return;
    case "withdrawBet":
      applyWithdrawBet(context, intent.seat);
      return;
    case "sitOut":
      applySitOut(context, intent.seat);
      return;
    case "leave":
      if (context.state.round === null) {
        applyLeaveBeforeLock(context, intent.seat);
      } else {
        applyLeaveDuringRound(context, intent.seat);
      }
      return;
    case "shuffle":
      applyShuffle(context, intent.order);
      return;
    case "timerExpired": {
      const deadline = context.state.nextDeadline;
      if (deadline === null) {
        throw new Error("A timer got past reduce with no deadline open");
      }
      applyTimer(context, deadline.timer);
      return;
    }
    case "hit":
      applyHit(context);
      return;
    case "stand":
      applyStand(context);
      return;
    case "insurance":
      applyInsurance(context, intent.seat, intent.take);
      return;
    case "evenMoney":
      applyEvenMoney(context, intent.seat, intent.take);
      return;
    case "double":
      applyDouble(context);
      return;
    case "surrender":
      applySurrender(context);
      return;
    case "split":
      applySplit(context);
      return;
  }
}

/** Every action on a round's hands or offers waits for its deal to land. */
function isBeforeOpening(
  { round }: TableState,
  intent: TableIntent,
  now: number,
): boolean {
  switch (intent.type) {
    case "insurance":
    case "evenMoney":
    case "hit":
    case "stand":
    case "double":
    case "split":
    case "surrender":
      return round !== null && round.opensAt !== null && now < round.opensAt;
    case "join":
    case "credit":
    case "shuffle":
    case "timerExpired":
    case "bet":
    case "withdrawBet":
    case "sitOut":
    case "leave":
      return false;
  }
}

export function reduce(
  state: TableState,
  intent: TableIntent,
  now: number,
): ReduceResult {
  const reason = isBeforeOpening(state, intent, now)
    ? "wrongPhase"
    : rejection(state, intent);
  if (reason !== null) {
    return { kind: "rejected", reason };
  }
  if (
    intent.type === "timerExpired" &&
    state.nextDeadline?.id !== intent.deadlineId
  ) {
    return { kind: "applied", state, events: [] };
  }
  const context = createContext(state, now);
  apply(context, intent);
  advanceRound(context);
  return { kind: "applied", state: context.state, events: context.events };
}
