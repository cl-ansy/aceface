import { addToBalance, emit, vacateSeat } from "./draft.ts";
import type { Context } from "./draft.ts";
import type { RejectReason } from "./intents.ts";
import { startRound } from "./round.ts";
import {
  CENTS_PER_CREDIT,
  MISSED_WINDOWS_BEFORE_RELEASE,
  SEAT_NUMBERS,
  isSeatNumber,
} from "./rules.ts";
import type { SeatNumber } from "./rules.ts";
import { balanceOf } from "./state.ts";
import type { RoundSummary, TableState } from "./state.ts";
import { reopenBetting, waitForFirstBet } from "./waiting.ts";

function isBettingOpen(state: TableState): boolean {
  return (
    state.pendingShuffle === null &&
    (state.phase === "waiting" || state.phase === "betting")
  );
}

export function joinRejection(
  state: TableState,
  seat: number,
): RejectReason | null {
  if (state.pendingShuffle !== null) {
    return "wrongPhase";
  }
  if (!isSeatNumber(seat)) {
    return "notAllowed";
  }
  return state.seats[seat] ? "seatTaken" : null;
}

export function applyJoin(
  context: Context,
  seat: SeatNumber,
  balanceCents: number,
): void {
  if (!Number.isInteger(balanceCents) || balanceCents < 0) {
    throw new Error(
      `A join needs a whole, non-negative balance: ${balanceCents}`,
    );
  }
  const balanceId = emit(context, { type: "seatJoined", seat, balanceCents });
  context.state.balances[balanceId] = balanceCents;
  context.state.seats[seat] = {
    balanceId,
    betCents: null,
    satOut: false,
    missedWindows: 0,
  };
  if (context.state.phase === "waiting") {
    waitForFirstBet(context);
  }
}

export function creditRejection(
  state: TableState,
  seat: SeatNumber,
): RejectReason | null {
  if (state.round !== null) {
    return "wrongPhase";
  }
  return state.seats[seat] ? null : "notSeated";
}

/** Money the host adds to a seat between rounds, such as a buy-in. */
export function applyCredit(
  context: Context,
  seat: SeatNumber,
  amountCents: number,
): void {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error(`A credit needs a whole, positive amount: ${amountCents}`);
  }
  const seatState = context.state.seats[seat];
  if (!seatState) {
    throw new Error(`Seat ${seat} is empty`);
  }
  emit(context, {
    type: "seatCredited",
    seat,
    amountCents,
    balanceCents: addToBalance(context.state, seatState, amountCents),
  });
}

export function betRejection(
  state: TableState,
  seat: SeatNumber,
  amountCents: number,
): RejectReason | null {
  if (!isBettingOpen(state)) {
    return "wrongPhase";
  }
  const seatState = state.seats[seat];
  if (!seatState) {
    return "notSeated";
  }
  const { minBetCents, maxBetCents } = state.rules;
  if (
    amountCents < minBetCents ||
    (maxBetCents !== null && amountCents > maxBetCents) ||
    !Number.isInteger(amountCents / CENTS_PER_CREDIT)
  ) {
    return "betOutOfRange";
  }
  const available = balanceOf(state, seatState) + (seatState.betCents ?? 0);
  return amountCents > available ? "insufficientBalance" : null;
}

export function applyBet(
  context: Context,
  seat: SeatNumber,
  amountCents: number,
): void {
  const { state, now } = context;
  const seatState = state.seats[seat];
  if (!seatState) {
    throw new Error(`Seat ${seat} is empty`);
  }
  const balanceCents = addToBalance(
    state,
    seatState,
    (seatState.betCents ?? 0) - amountCents,
  );
  seatState.betCents = amountCents;
  seatState.satOut = false;

  const opensWindow = state.phase === "waiting";
  const deadlineAt = opensWindow ? now + state.rules.bettingWindowMs : null;
  const seq = emit(context, {
    type: "betPlaced",
    seat,
    amountCents,
    balanceCents,
    deadlineAt,
  });
  if (deadlineAt !== null) {
    state.phase = "betting";
    state.nextDeadline = { id: seq, timer: "betting", at: deadlineAt };
  }
  closeBettingIfEveryoneActed(context);
}

export function withdrawBetRejection(
  state: TableState,
  seat: SeatNumber,
): RejectReason | null {
  if (!isBettingOpen(state)) {
    return "wrongPhase";
  }
  const seatState = state.seats[seat];
  if (!seatState) {
    return "notSeated";
  }
  return seatState.betCents === null ? "notAllowed" : null;
}

export function applyWithdrawBet(context: Context, seat: SeatNumber): void {
  const seatState = context.state.seats[seat];
  if (!seatState) {
    throw new Error(`Seat ${seat} is empty`);
  }
  const balanceCents = addToBalance(
    context.state,
    seatState,
    seatState.betCents ?? 0,
  );
  seatState.betCents = null;
  emit(context, { type: "betWithdrawn", seat, balanceCents });
}

export function sitOutRejection(
  state: TableState,
  seat: SeatNumber,
): RejectReason | null {
  if (state.pendingShuffle !== null || state.phase !== "betting") {
    return "wrongPhase";
  }
  const seatState = state.seats[seat];
  if (!seatState) {
    return "notSeated";
  }
  return seatState.satOut ? "notAllowed" : null;
}

export function applySitOut(context: Context, seat: SeatNumber): void {
  const seatState = context.state.seats[seat];
  if (!seatState) {
    throw new Error(`Seat ${seat} is empty`);
  }
  const balanceCents = addToBalance(
    context.state,
    seatState,
    seatState.betCents ?? 0,
  );
  seatState.betCents = null;
  seatState.satOut = true;
  emit(context, { type: "satOut", seat, balanceCents });
  closeBettingIfEveryoneActed(context);
}

export function applyLeaveBeforeLock(context: Context, seat: SeatNumber): void {
  const { state } = context;
  const betCents = state.seats[seat]?.betCents ?? 0;
  const balanceCents = vacateSeat(state, seat) + betCents;
  emit(context, { type: "seatLeft", seat, balanceCents });
  if (Object.keys(state.seats).length === 0) {
    waitForFirstBet(context);
  } else if (state.phase === "betting") {
    closeBettingIfEveryoneActed(context);
  }
}

function closeBettingIfEveryoneActed(context: Context): void {
  const everyoneActed = Object.values(context.state.seats).every(
    (seatState) => seatState.betCents !== null || seatState.satOut,
  );
  if (everyoneActed) {
    closeBetting(context);
  }
}

function cardCount({ dealer, hands }: RoundSummary): number {
  return hands.reduce(
    (count, { cards }) => count + cards.length,
    dealer.length,
  );
}

export function closeBetting(context: Context): void {
  const { state } = context;
  const clearedCards = state.lastRound ? cardCount(state.lastRound) : 0;
  state.nextDeadline = null;
  state.lastRound = null;
  delete state.lastRoundEndedAt;
  emit(context, { type: "betsLocked" });

  const bets: Array<{ seat: SeatNumber; betCents: number }> = [];
  for (const seat of SEAT_NUMBERS) {
    const seatState = state.seats[seat];
    if (!seatState) {
      continue;
    }
    if (seatState.betCents === null) {
      seatState.missedWindows += 1;
    } else {
      seatState.missedWindows = 0;
      bets.push({ seat, betCents: seatState.betCents });
    }
    seatState.betCents = null;
    seatState.satOut = false;
    if (seatState.missedWindows >= MISSED_WINDOWS_BEFORE_RELEASE) {
      const balanceCents = vacateSeat(state, seat);
      emit(context, { type: "seatReleased", seat, balanceCents });
    }
  }

  if (bets.length === 0) {
    reopenBetting(context);
    return;
  }
  startRound(context, bets, clearedCards);
}
