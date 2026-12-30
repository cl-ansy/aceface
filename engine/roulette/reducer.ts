import type { RandomInt } from "../shoe.ts";
import type { TableEvent, TableEventBody } from "./events.ts";
import type { PlayerActionType, RejectReason, TableIntent } from "./intents.ts";
import {
  CENTS_PER_CREDIT,
  IDLE_TABLE_MS,
  isSeatNumber,
  MISSED_WINDOWS_BEFORE_RELEASE,
  SEAT_NUMBERS,
  SPIN_MS,
} from "./rules.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { spotCreditCents } from "./spots.ts";
import { balanceOf, hasBets, stakeCents, withPastPocket } from "./state.ts";
import type { Bets, RoundSummary, Seat, TableState } from "./state.ts";
import { POCKETS } from "./wheel.ts";
import type { Pocket } from "./wheel.ts";

export type ReduceResult =
  | {
      readonly kind: "applied";
      readonly state: TableState;
      readonly events: ReadonlyArray<TableEvent>;
    }
  | { readonly kind: "rejected"; readonly reason: RejectReason };

type Mutable<T> = { -readonly [Key in keyof T]: T[Key] };

type DraftSeat = Mutable<Seat>;

/** A copy the reducer may write to. What's inside a seat's fields is only ever replaced. */
type Draft = Omit<Mutable<TableState>, "seats" | "balances"> & {
  readonly seats: Partial<Record<SeatNumber, DraftSeat>>;
  readonly balances: Record<number, number>;
};

type Context = {
  readonly state: Draft;
  readonly events: Array<TableEvent>;
  readonly now: number;
  readonly randomInt: RandomInt;
};

function draftOf(state: TableState): Draft {
  return {
    ...state,
    seats: Object.fromEntries(
      Object.entries(state.seats).map(([seat, seatState]) => [
        seat,
        { ...seatState },
      ]),
    ),
    balances: { ...state.balances },
  };
}

function emit({ state, events }: Context, body: TableEventBody): void {
  state.seq += 1;
  events.push({ ...body, seq: state.seq });
}

function seatOf({ state }: Context, seat: SeatNumber): DraftSeat {
  const seatState = state.seats[seat];
  if (seatState === undefined) {
    throw new Error(`Seat ${seat} is empty`);
  }
  return seatState;
}

/** Adds to a seated player's balance, or takes from it, and returns the new one. */
function addToBalance(
  { state }: Context,
  seatState: Seat,
  cents: number,
): number {
  const balanceCents = balanceOf(state, seatState) + cents;
  state.balances[seatState.balanceId] = balanceCents;
  return balanceCents;
}

/** Removes a player from their seat, and returns the balance they go with. */
function vacateSeat(context: Context, seat: SeatNumber): number {
  const { state } = context;
  const seatState = seatOf(context, seat);
  const balanceCents = balanceOf(state, seatState);
  delete state.seats[seat];
  delete state.balances[seatState.balanceId];
  return balanceCents;
}

function hasAnyBets({ seats }: Pick<TableState, "seats">): boolean {
  return Object.values(seats).some(({ bets }) => hasBets(bets));
}

function joinRejection(state: TableState, seat: number): RejectReason | null {
  if (!isSeatNumber(seat)) {
    return "notAllowed";
  }
  return state.seats[seat] ? "seatTaken" : null;
}

function isInRange(
  amountCents: number,
  { minBetCents, maxBetCents }: TableRules,
): boolean {
  return (
    amountCents >= minBetCents &&
    (maxBetCents === null || amountCents <= maxBetCents) &&
    Number.isInteger(amountCents / CENTS_PER_CREDIT)
  );
}

function betsRejection(
  state: TableState,
  seatState: Seat,
  bets: Bets,
): RejectReason | null {
  if (!hasBets(bets) && !hasBets(seatState.bets)) {
    return "notAllowed";
  }
  if (!Object.values(bets).every((amount) => isInRange(amount, state.rules))) {
    return "betOutOfRange";
  }
  const available = balanceOf(state, seatState) + stakeCents(seatState.bets);
  return stakeCents(bets) > available ? "insufficientBalance" : null;
}

function readyRejection(
  state: TableState,
  { isReady }: Seat,
): RejectReason | null {
  return isReady || !hasAnyBets(state) ? "notAllowed" : null;
}

function rejection(
  state: TableState,
  intent: TableIntent,
): RejectReason | null {
  if (intent.type === "timerExpired") {
    return null;
  }
  if (intent.type === "join") {
    return joinRejection(state, intent.seat);
  }
  const seatState = state.seats[intent.seat];
  if (seatState === undefined) {
    return "notSeated";
  }
  switch (intent.type) {
    case "setBets":
      return betsRejection(state, seatState, intent.bets);
    case "ready":
      return readyRejection(state, seatState);
    case "credit":
    case "leave":
      return null;
  }
}

/** Every action but `setBets`, which takes amounts the view's limits cover. */
export type LegalAction = Exclude<PlayerActionType, "setBets">;

const LEGAL_ACTION_ORDER = [
  "ready",
  "leave",
] as const satisfies ReadonlyArray<LegalAction>;

// Fails the typecheck, naming it, when the list above misses one.
type _Unlisted<
  Missing extends never = Exclude<
    LegalAction,
    (typeof LEGAL_ACTION_ORDER)[number]
  >,
> = Missing;

/** The actions the reducer would accept from this seat now. */
export function legalActions(
  state: TableState,
  seat: SeatNumber,
): ReadonlyArray<LegalAction> {
  return LEGAL_ACTION_ORDER.filter(
    (type) => rejection(state, { type, seat }) === null,
  );
}

/** The table waits for a first bet, for only so long while anyone holds a seat. */
function waitForFirstBet({ state, now }: Context): void {
  state.phase = "waiting";
  state.nextDeadline =
    Object.keys(state.seats).length === 0
      ? null
      : { id: state.seq, timer: "idle", at: now + IDLE_TABLE_MS };
}

function applyJoin(
  context: Context,
  seat: SeatNumber,
  balanceCents: number,
): void {
  if (!Number.isInteger(balanceCents) || balanceCents < 0) {
    throw new Error(
      `A join needs a whole, non-negative balance: ${balanceCents}`,
    );
  }
  emit(context, { type: "seatJoined", seat, balanceCents });
  const balanceId = context.state.seq;
  context.state.balances[balanceId] = balanceCents;
  context.state.seats[seat] = {
    balanceId,
    bets: {},
    isReady: false,
    missedWindows: 0,
    lastBets: {},
  };
  if (context.state.phase === "waiting") {
    waitForFirstBet(context);
  }
}

function applyCredit(
  context: Context,
  seat: SeatNumber,
  amountCents: number,
): void {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error(`A credit needs a whole, positive amount: ${amountCents}`);
  }
  emit(context, {
    type: "seatCredited",
    seat,
    amountCents,
    balanceCents: addToBalance(context, seatOf(context, seat), amountCents),
  });
}

function applyBets(context: Context, seat: SeatNumber, bets: Bets): void {
  const { state, now } = context;
  const seatState = seatOf(context, seat);
  const balanceCents = addToBalance(
    context,
    seatState,
    stakeCents(seatState.bets) - stakeCents(bets),
  );
  seatState.bets = bets;
  seatState.isReady = false;

  // Someone who skips the spin's animation can't use up the others' window.
  const deadlineAt =
    state.phase === "waiting"
      ? Math.max(now, state.ballLandsAt ?? now) + state.rules.bettingWindowMs
      : null;
  emit(context, {
    type: "betsSet",
    seat,
    bets,
    balanceCents,
    deadlineAt,
  });
  if (deadlineAt !== null) {
    state.phase = "betting";
    state.nextDeadline = { id: state.seq, timer: "betting", at: deadlineAt };
  }
}

function applyReady(context: Context, seat: SeatNumber): void {
  seatOf(context, seat).isReady = true;
  emit(context, { type: "seatReady", seat });
  closeBettingIfEveryoneReady(context);
}

function applyLeave(context: Context, seat: SeatNumber): void {
  const { state } = context;
  const { bets } = seatOf(context, seat);
  const balanceCents = vacateSeat(context, seat) + stakeCents(bets);
  emit(context, { type: "seatLeft", seat, balanceCents });
  if (Object.keys(state.seats).length === 0) {
    waitForFirstBet(context);
  } else {
    closeBettingIfEveryoneReady(context);
  }
}

function closeBettingIfEveryoneReady(context: Context): void {
  const { state } = context;
  const isEveryoneReady = Object.values(state.seats).every(
    ({ isReady }) => isReady,
  );
  if (isEveryoneReady && hasAnyBets(state)) {
    closeBetting(context);
  }
}

function releaseSeat(context: Context, seat: SeatNumber): void {
  const balanceCents = vacateSeat(context, seat);
  emit(context, { type: "seatReleased", seat, balanceCents });
}

function closeBetting(context: Context): void {
  const { state } = context;
  emit(context, { type: "betsLocked" });
  for (const seat of SEAT_NUMBERS) {
    const seatState = state.seats[seat];
    if (seatState === undefined) {
      continue;
    }
    seatState.isReady = false;
    seatState.missedWindows = hasBets(seatState.bets)
      ? 0
      : seatState.missedWindows + 1;
    if (seatState.missedWindows >= MISSED_WINDOWS_BEFORE_RELEASE) {
      releaseSeat(context, seat);
    }
  }
  if (hasAnyBets(state)) {
    spin(context);
  }
  state.bettingSeq = state.seq;
  waitForFirstBet(context);
}

function drawPocket(randomInt: RandomInt): Pocket {
  const index = randomInt(POCKETS.length);
  const pocket = POCKETS[index];
  if (pocket === undefined) {
    throw new Error(`randomInt(${POCKETS.length}) returned ${index}`);
  }
  return pocket;
}

/** Draws and pays in one go, so no state is ever stored with a number nobody has been sent. */
function spin(context: Context): void {
  const { state, now, randomInt } = context;
  const pocket = drawPocket(randomInt);
  emit(context, { type: "numberDrawn", pocket });

  const settled: Array<RoundSummary["seats"][number]> = [];
  for (const seat of SEAT_NUMBERS) {
    const seatState = state.seats[seat];
    if (seatState === undefined || !hasBets(seatState.bets)) {
      continue;
    }
    const { bets } = seatState;
    const creditCents = Object.entries(bets).reduce(
      (sum, [spotId, amount]) => sum + spotCreditCents(spotId, amount, pocket),
      0,
    );
    const netCents = creditCents - stakeCents(bets);
    seatState.bets = {};
    seatState.lastBets = bets;
    settled.push({ seat, bets, netCents });
    emit(context, {
      type: "betsSettled",
      seat,
      netCents,
      creditCents,
      balanceCents: addToBalance(context, seatState, creditCents),
    });
  }

  const summary = { pocket, seats: settled };
  const ballLandsAt = now + SPIN_MS;
  emit(context, { type: "roundEnded", summary, ballLandsAt });
  state.lastRound = summary;
  state.pastPockets = withPastPocket(state.pastPockets, pocket);
  state.ballLandsAt = ballLandsAt;
}

function releaseIdleSeats(context: Context): void {
  for (const seat of SEAT_NUMBERS) {
    if (context.state.seats[seat] !== undefined) {
      releaseSeat(context, seat);
    }
  }
  context.state.nextDeadline = null;
}

function apply(context: Context, intent: TableIntent): void {
  switch (intent.type) {
    case "join":
      applyJoin(context, intent.seat, intent.balanceCents);
      return;
    case "credit":
      applyCredit(context, intent.seat, intent.amountCents);
      return;
    case "setBets":
      applyBets(context, intent.seat, intent.bets);
      return;
    case "ready":
      applyReady(context, intent.seat);
      return;
    case "leave":
      applyLeave(context, intent.seat);
      return;
    case "timerExpired":
      if (context.state.nextDeadline?.timer === "idle") {
        releaseIdleSeats(context);
      } else {
        closeBetting(context);
      }
      return;
  }
}

/** `randomInt` is called once for each spin, as its bets lock, and never before. */
export function reduce(
  state: TableState,
  intent: TableIntent,
  now: number,
  randomInt: RandomInt,
): ReduceResult {
  const reason = rejection(state, intent);
  if (reason !== null) {
    return { kind: "rejected", reason };
  }
  if (
    intent.type === "timerExpired" &&
    state.nextDeadline?.id !== intent.deadlineId
  ) {
    return { kind: "applied", state, events: [] };
  }
  const context: Context = {
    state: draftOf(state),
    events: [],
    now,
    randomInt,
  };
  apply(context, intent);
  return { kind: "applied", state: context.state, events: context.events };
}
