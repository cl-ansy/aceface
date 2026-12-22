import { peek } from "./peek.ts";
import { emit } from "./draft.ts";
import type { Context, DraftRound } from "./draft.ts";
import type { RejectReason } from "./intents.ts";
import { windowStart } from "./opening.ts";
import { roundSeatRejection } from "./rejections.ts";
import { INSURANCE_SHARE_OF_BET } from "./rules.ts";
import type { SeatNumber } from "./rules.ts";
import { credit, netCents } from "./settlement.ts";
import type { InsuranceOffer, TableState } from "./state.ts";

/**
 * One window for every seat at once, before the peek. A natural is offered
 * even money, any other hand insurance if the balance covers half the bet.
 */
export function openInsurance(context: Context, round: DraftRound): void {
  const { state } = context;
  const offers: Array<InsuranceOffer> = [];
  for (const hand of round.hands) {
    if (round.departedSeats.includes(hand.seat)) {
      continue;
    }
    if (hand.status === "natural") {
      offers.push({ seat: hand.seat, kind: "evenMoney", answer: "pending" });
      continue;
    }
    const amountCents = hand.betCents * INSURANCE_SHARE_OF_BET;
    const balanceCents = state.seats[hand.seat]?.balanceCents ?? 0;
    if (balanceCents >= amountCents) {
      offers.push({
        seat: hand.seat,
        kind: "insurance",
        amountCents,
        answer: "pending",
        settled: false,
      });
    }
  }
  round.insurance = offers;
  state.phase = "insurance";

  const { opensAt, startsAt } = windowStart(context, round, {
    peeks: offers.length === 0,
  });
  const deadlineAt =
    offers.length > 0 ? startsAt + state.rules.insuranceWindowMs : null;
  const seq = emit(context, {
    type: "insuranceOffered",
    offers: offers.map(({ seat, kind }) => ({ seat, kind })),
    opensAt,
    deadlineAt,
  });
  if (deadlineAt !== null) {
    state.nextDeadline = { id: seq, timer: "insurance", at: deadlineAt };
  }
}

/** Closes the window once every offer has an answer, then peeks. */
export function insuranceStep(context: Context): boolean {
  const { state } = context;
  const { round } = state;
  if (
    round === null ||
    round.insurance.some(({ answer }) => answer === "pending")
  ) {
    return false;
  }
  state.nextDeadline = null;
  emit(context, {
    type: "insuranceClosed",
    taken: round.insurance.flatMap((offer) =>
      offer.kind === "insurance" && offer.answer === "taken"
        ? [
            {
              seat: offer.seat,
              amountCents: offer.amountCents,
              balanceCents: round.departedSeats.includes(offer.seat)
                ? null
                : (state.seats[offer.seat]?.balanceCents ?? null),
            },
          ]
        : [],
    ),
  });
  peek(context, round);
  return true;
}

export function answerRejection(
  state: TableState,
  seat: SeatNumber,
  kind: InsuranceOffer["kind"],
): RejectReason | null {
  const seatRejection = roundSeatRejection(state, seat, "insurance");
  if (seatRejection !== null) {
    return seatRejection;
  }
  const offer = state.round?.insurance.find(
    (candidate) => candidate.seat === seat,
  );
  return offer?.kind === kind && offer.answer === "pending"
    ? null
    : "notAllowed";
}

type DraftOffer = DraftRound["insurance"][number];

function pendingOffer(context: Context, seat: SeatNumber): DraftOffer {
  const offer = context.state.round?.insurance.find(
    (candidate) => candidate.seat === seat && candidate.answer === "pending",
  );
  if (!offer) {
    throw new Error(`Seat ${seat} has no open offer`);
  }
  return offer;
}

export function applyInsurance(
  context: Context,
  seat: SeatNumber,
  take: boolean,
): void {
  const offer = pendingOffer(context, seat);
  const seatState = context.state.seats[seat];
  if (offer.kind !== "insurance" || !seatState) {
    throw new Error(`Seat ${seat} has no insurance offer`);
  }
  offer.answer = take ? "taken" : "declined";
  if (take) {
    seatState.balanceCents -= offer.amountCents;
  }
}

/** Even money settles the blackjack at 1 to 1 at once, before the peek. */
export function applyEvenMoney(
  context: Context,
  seat: SeatNumber,
  take: boolean,
): void {
  const offer = pendingOffer(context, seat);
  offer.answer = take ? "taken" : "declined";
  const { round } = context.state;
  const hand = round?.hands.find((candidate) => candidate.seat === seat);
  if (!take || !round || !hand) {
    return;
  }
  const net = netCents(hand.betCents, "evenMoney");
  const creditCents = hand.betCents + net;
  hand.status = "evenMoney";
  hand.settlement = { result: "evenMoney", netCents: net };
  emit(context, {
    type: "handSettled",
    seat,
    hand: hand.id,
    result: "evenMoney",
    netCents: net,
    creditCents,
    balanceCents: credit(context, round, seat, creditCents),
  });
}

/** The window's timer ran out: every unanswered offer declines. */
export function declineUnanswered(context: Context): void {
  for (const offer of context.state.round?.insurance ?? []) {
    if (offer.answer === "pending") {
      offer.answer = "declined";
    }
  }
}

/** A player who leaves declines their open offer without waiting. */
export function declineOnLeave(context: Context, seat: SeatNumber): void {
  for (const offer of context.state.round?.insurance ?? []) {
    if (offer.seat === seat && offer.answer === "pending") {
      offer.answer = "declined";
    }
  }
}
