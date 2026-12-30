import { addToBalance, emit } from "./draft.ts";
import type { Context, DraftHand, DraftRound } from "./draft.ts";
import { BLACKJACK_TOTAL, handValue, isTwoCardTwentyOne } from "./hand.ts";
import {
  BLACKJACK_PAYOUT,
  INSURANCE_PAYOUT,
  SURRENDER_LOSS_SHARE,
} from "./rules.ts";
import type { SeatNumber } from "./rules.ts";
import { fullShoe } from "./state.ts";
import type { Hand, HandResult, PlayerHand } from "./state.ts";
import { reopenBetting } from "./waiting.ts";

/** Net per hand as a multiple of its whole stake (`rules.md` section 9). */
const NET_MULTIPLIER: Readonly<Record<HandResult, number>> = {
  blackjack: BLACKJACK_PAYOUT,
  win: 1,
  push: 0,
  lose: -1,
  bust: -1,
  surrender: -SURRENDER_LOSS_SHARE,
  evenMoney: 1,
};

function handResult(hand: PlayerHand, dealer: Hand): HandResult {
  const dealerBlackjack = isTwoCardTwentyOne(dealer);
  switch (hand.status) {
    case "natural":
      return dealerBlackjack ? "push" : "blackjack";
    case "evenMoney":
      return "evenMoney";
    case "surrendered":
      return "surrender";
    case "busted":
      return "bust";
    case "waiting":
    case "acting":
    case "stood":
      break;
  }
  if (dealerBlackjack) {
    return "lose";
  }
  const playerTotal = handValue(hand.cards).total;
  const dealerTotal = handValue(dealer).total;
  if (dealerTotal > BLACKJACK_TOTAL || playerTotal > dealerTotal) {
    return "win";
  }
  return playerTotal === dealerTotal ? "push" : "lose";
}

function netCents(betCents: number, result: HandResult): number {
  return betCents * NET_MULTIPLIER[result];
}

/**
 * Pays the seat, or returns null when its player has left, in which case
 * the host pays the credit into their wallet.
 */
function credit(
  context: Context,
  round: DraftRound,
  seat: SeatNumber,
  creditCents: number,
): number | null {
  if (round.departedSeats.includes(seat)) {
    return null;
  }
  const seatState = context.state.seats[seat];
  if (!seatState) {
    throw new Error(`Seat ${seat} has hands but no player`);
  }
  return addToBalance(context.state, seatState, creditCents);
}

export function settleHand(
  context: Context,
  round: DraftRound,
  hand: DraftHand,
  result: HandResult,
): void {
  const net = netCents(hand.betCents, result);
  const creditCents = hand.betCents + net;
  hand.settlement = { result, netCents: net };
  emit(context, {
    type: "handSettled",
    seat: hand.seat,
    hand: hand.id,
    result,
    netCents: net,
    creditCents,
    balanceCents: credit(context, round, hand.seat, creditCents),
  });
}

/** The round's cards join the discards, and a cut card out means a new shoe. */
function endRound(context: Context, round: DraftRound): void {
  const { state } = context;
  state.shoe.discards.push(
    ...round.dealer,
    ...round.hands.flatMap((hand) => hand.cards),
  );
  state.round = null;
  reopenBetting(context);
  if (state.shoe.cutCardReached) {
    state.pendingShuffle = fullShoe(state.rules.deckCount);
    emit(context, { type: "shuffleNeeded" });
  }
}

export function settleRound(context: Context, round: DraftRound): void {
  for (const hand of round.hands) {
    if (hand.settlement !== null) {
      continue;
    }
    settleHand(context, round, hand, handResult(hand, round.dealer));
  }

  const dealerBlackjack = isTwoCardTwentyOne(round.dealer);
  const insurance: Array<{ seat: SeatNumber; netCents: number }> = [];
  for (const offer of round.insurance) {
    if (offer.kind !== "insurance" || offer.answer !== "taken") {
      continue;
    }
    const net = dealerBlackjack
      ? offer.amountCents * INSURANCE_PAYOUT
      : -offer.amountCents;
    const creditCents = offer.amountCents + net;
    offer.settled = true;
    insurance.push({ seat: offer.seat, netCents: net });
    emit(context, {
      type: "insuranceSettled",
      seat: offer.seat,
      netCents: net,
      creditCents,
      balanceCents: credit(context, round, offer.seat, creditCents),
    });
  }

  const summary = {
    dealer: [...round.dealer],
    hands: round.hands.map((hand) => {
      if (hand.settlement === null) {
        throw new Error(`Hand ${hand.id} ended the round unsettled`);
      }
      return {
        seat: hand.seat,
        hand: hand.id,
        cards: [...hand.cards],
        betCents: hand.betCents,
        doubled: hand.doubled,
        natural: hand.status === "natural" || hand.status === "evenMoney",
        ...hand.settlement,
      };
    }),
    insurance,
    departedSeats: [...round.departedSeats],
  };
  emit(context, {
    type: "roundEnded",
    summary,
    endedAt: context.now,
    record: round.record ?? null,
  });
  context.state.lastRound = summary;
  context.state.lastRoundEndedAt = context.now;
  endRound(context, round);
}
