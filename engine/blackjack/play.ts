import { recordMove, withPlayerBack } from "./decisions.ts";
import { addToBalance, emit, vacateSeat } from "./draft.ts";
import type { Context, DraftHand, DraftRound } from "./draft.ts";
import {
  BLACKJACK_TOTAL,
  cardValue,
  handValue,
  isAce,
  isTenValue,
} from "./hand.ts";
import type { RejectReason } from "./intents.ts";
import { declineOnLeave } from "./insurance.ts";
import { windowStart } from "./opening.ts";
import { roundSeatRejection } from "./rejections.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { drawCard } from "./shoe.ts";
import { balanceOf } from "./state.ts";
import type { PlayerHand, Round, TableState } from "./state.ts";
import type { PlayMove } from "./strategy.ts";

export function actingHand<Hand extends PlayerHand>(round: {
  readonly hands: ReadonlyArray<Hand>;
}): Hand | undefined {
  return round.hands.find((hand) => hand.status === "acting");
}

/** The acting hand has had its turnStarted and waits for its player. */
function isAwaitingDecision(state: TableState): boolean {
  return state.nextDeadline?.timer === "turn";
}

function finishHand(
  context: Context,
  hand: DraftHand,
  status: "stood" | "busted",
): void {
  hand.status = status;
  emit(context, {
    type: status === "stood" ? "handStood" : "handBusted",
    seat: hand.seat,
    hand: hand.id,
  });
}

function startTurn(context: Context, round: DraftRound, hand: DraftHand): void {
  const { state } = context;
  const upcard = round.dealer[0];
  const { opensAt, startsAt } = windowStart(context, round, {
    peeks: upcard !== undefined && isTenValue(upcard),
  });
  const deadlineAt = startsAt + state.rules.turnTimeoutMs;
  const seq = emit(context, {
    type: "turnStarted",
    seat: hand.seat,
    hand: hand.id,
    opensAt,
    deadlineAt,
  });
  state.nextDeadline = { id: seq, timer: "turn", at: deadlineAt };
}

function dealToHand(context: Context, hand: DraftHand): void {
  const card = drawCard(context);
  if (card === null) {
    return;
  }
  hand.cards.push(card);
  hand.drawPending = false;
  emit(context, {
    type: "cardDealt",
    to: { seat: hand.seat, hand: hand.id },
    card,
    faceDown: false,
  });
}

function isSplitAce(hand: PlayerHand): boolean {
  const first = hand.cards[0];
  return hand.fromSplit && first !== undefined && isAce(first);
}

function splitAllowed(
  round: Round,
  hand: PlayerHand,
  rules: TableRules,
): boolean {
  const [first, second] = hand.cards;
  const seatHands = round.hands.filter(({ seat }) => seat === hand.seat);
  return (
    hand.cards.length === 2 &&
    first !== undefined &&
    second !== undefined &&
    cardValue(first) === cardValue(second) &&
    seatHands.length < rules.maxSplitHands &&
    (!isSplitAce(hand) || rules.resplitAces)
  );
}

function coversBet(state: TableState, hand: PlayerHand): boolean {
  const seatState = state.seats[hand.seat];
  return (
    seatState !== undefined && balanceOf(state, seatState) >= hand.betCents
  );
}

/** A hand that stands with nothing for its player to decide. */
function standsByItself(
  state: TableState,
  round: Round,
  hand: PlayerHand,
): boolean {
  return (
    handValue(hand.cards).total === BLACKJACK_TOTAL ||
    hand.doubled ||
    (isSplitAce(hand) &&
      !state.rules.hitSplitAces &&
      !(splitAllowed(round, hand, state.rules) && coversBet(state, hand)))
  );
}

/** Leaving counts as standing, on a hand that had something to decide. */
function recordDepartedStand(
  { state }: Context,
  round: DraftRound,
  hand: DraftHand,
): void {
  const { record } = round;
  if (!record) {
    return;
  }
  const table = withPlayerBack(state, record, hand.seat);
  if (!standsByItself(table, round, hand)) {
    recordMove(record, table, hand, "stand");
  }
}

export function playStep(context: Context): boolean {
  const { state } = context;
  const { round } = state;
  if (round === null) {
    return false;
  }
  const hand =
    actingHand(round) ?? round.hands.find(({ status }) => status === "waiting");
  if (hand === undefined) {
    state.phase = "dealerPlay";
    return true;
  }
  hand.status = "acting";

  if (hand.cards.length < 2 || hand.drawPending) {
    dealToHand(context, hand);
    return true;
  }
  if (isAwaitingDecision(state)) {
    return false;
  }

  if (handValue(hand.cards).total > BLACKJACK_TOTAL) {
    finishHand(context, hand, "busted");
  } else if (round.departedSeats.includes(hand.seat)) {
    recordDepartedStand(context, round, hand);
    finishHand(context, hand, "stood");
  } else if (standsByItself(state, round, hand)) {
    finishHand(context, hand, "stood");
  } else {
    startTurn(context, round, hand);
    return false;
  }
  return true;
}

/** Shared by every action on a hand: hit, stand, double, split, surrender. */
export function turnRejection(
  state: TableState,
  seat: SeatNumber,
): RejectReason | null {
  const seatRejection = roundSeatRejection(state, seat, "playing");
  if (seatRejection !== null) {
    return seatRejection;
  }
  const hand = state.round && actingHand(state.round);
  return hand?.seat === seat && isAwaitingDecision(state)
    ? null
    : "notYourTurn";
}

/** Records the player's move before it changes anything, which needs their timer still open. */
function stopTimerOnActingHand(context: Context, move: PlayMove): DraftHand {
  const { round } = context.state;
  const hand = round && actingHand(round);
  if (!hand) {
    throw new Error("No hand is acting");
  }
  if (round.record) {
    recordMove(round.record, context.state, hand, move);
  }
  context.state.nextDeadline = null;
  return hand;
}

export function hitRejection(
  state: TableState,
  seat: SeatNumber,
): RejectReason | null {
  const turn = turnRejection(state, seat);
  if (turn !== null) {
    return turn;
  }
  return isSplitAce(seatActingHand(state)) && !state.rules.hitSplitAces
    ? "notAllowed"
    : null;
}

export function applyHit(context: Context): void {
  stopTimerOnActingHand(context, "hit").drawPending = true;
}

export function applyStand(context: Context): void {
  finishHand(context, stopTimerOnActingHand(context, "stand"), "stood");
}

const DOUBLE_TOTALS: Readonly<
  Record<TableRules["doubleOn"], ReadonlyArray<number> | "any">
> = {
  anyTwo: "any",
  nineToEleven: [9, 10, 11],
  tenToEleven: [10, 11],
};

/** The hand the seat is acting on, once turnRejection has passed. */
function seatActingHand(state: TableState): PlayerHand {
  const hand = state.round && actingHand(state.round);
  if (!hand) {
    throw new Error("No hand is acting");
  }
  return hand;
}

export function doubleRejection(
  state: TableState,
  seat: SeatNumber,
): RejectReason | null {
  const turn = turnRejection(state, seat);
  if (turn !== null) {
    return turn;
  }
  const hand = seatActingHand(state);
  const allowedTotals = DOUBLE_TOTALS[state.rules.doubleOn];
  if (
    hand.cards.length !== 2 ||
    isSplitAce(hand) ||
    (hand.fromSplit && !state.rules.doubleAfterSplit) ||
    (allowedTotals !== "any" &&
      !allowedTotals.includes(handValue(hand.cards).total))
  ) {
    return "notAllowed";
  }
  return coversBet(state, hand) ? null : "insufficientBalance";
}

/** The full bet again, then exactly one card. */
export function applyDouble(context: Context): void {
  const hand = stopTimerOnActingHand(context, "double");
  const seatState = context.state.seats[hand.seat];
  if (!seatState) {
    throw new Error(`Seat ${hand.seat} has no player`);
  }
  const balanceCents = addToBalance(context.state, seatState, -hand.betCents);
  hand.betCents *= 2;
  hand.doubled = true;
  hand.drawPending = true;
  emit(context, {
    type: "handDoubled",
    seat: hand.seat,
    hand: hand.id,
    betCents: hand.betCents,
    balanceCents,
  });
}

export function splitRejection(
  state: TableState,
  seat: SeatNumber,
): RejectReason | null {
  const turn = turnRejection(state, seat);
  if (turn !== null) {
    return turn;
  }
  const { round } = state;
  const hand = seatActingHand(state);
  if (round === null || !splitAllowed(round, hand, state.rules)) {
    return "notAllowed";
  }
  return coversBet(state, hand) ? null : "insufficientBalance";
}

/**
 * A second full bet. The new hand takes the second card and plays right
 * after its source, which gets its own second card first.
 */
export function applySplit(context: Context): void {
  const hand = stopTimerOnActingHand(context, "split");
  const { round, seats } = context.state;
  const seatState = seats[hand.seat];
  const secondCard = hand.cards[1];
  if (!round || !seatState || secondCard === undefined) {
    throw new Error(`Hand ${hand.id} can't split`);
  }
  const balanceCents = addToBalance(context.state, seatState, -hand.betCents);
  const newHand: DraftHand = {
    id: round.hands.length,
    seat: hand.seat,
    cards: [secondCard],
    betCents: hand.betCents,
    fromSplit: true,
    doubled: false,
    drawPending: false,
    status: "waiting",
    settlement: null,
  };
  hand.cards = hand.cards.slice(0, 1);
  hand.fromSplit = true;
  round.hands.splice(round.hands.indexOf(hand) + 1, 0, newHand);
  emit(context, {
    type: "handSplit",
    seat: hand.seat,
    hand: hand.id,
    newHand: newHand.id,
    betCents: newHand.betCents,
    balanceCents,
  });
}

/** Only as the first decision on a hand dealt from the shoe, never a split hand. */
export function surrenderRejection(
  state: TableState,
  seat: SeatNumber,
): RejectReason | null {
  const turn = turnRejection(state, seat);
  if (turn !== null) {
    return turn;
  }
  const hand = seatActingHand(state);
  return state.rules.surrender === "late" &&
    hand.cards.length === 2 &&
    !hand.fromSplit
    ? null
    : "notAllowed";
}

export function applySurrender(context: Context): void {
  const hand = stopTimerOnActingHand(context, "surrender");
  hand.status = "surrendered";
  emit(context, {
    type: "handSurrendered",
    seat: hand.seat,
    hand: hand.id,
  });
}

/**
 * The seat frees at once. Its hands stay in the round, stand when their turn
 * comes and settle to the player's wallet.
 */
export function applyLeaveDuringRound(
  context: Context,
  seat: SeatNumber,
): void {
  const { state } = context;
  const { round } = state;
  if (!state.seats[seat] || round === null) {
    throw new Error(`Seat ${seat} can't leave a round it isn't in`);
  }
  const balanceCents = vacateSeat(state, seat);
  emit(context, { type: "seatLeft", seat, balanceCents });
  if (round.hands.some((hand) => hand.seat === seat)) {
    round.departedSeats.push(seat);
    if (round.record) {
      // A later player leaving the seat has no hand in the round.
      round.record.departedBalances[seat] ??= balanceCents;
    }
  }
  declineOnLeave(context, seat);
  if (actingHand(round)?.seat === seat && isAwaitingDecision(state)) {
    state.nextDeadline = null;
  }
}
