import { emit } from "./draft.ts";
import type { Context, DraftHand, DraftRound } from "./draft.ts";
import { isAce, isTenValue, isTwoCardTwentyOne } from "./hand.ts";
import { settleRound } from "./settlement.ts";
import { drawCard } from "./shoe.ts";

/** First cards in seat order, dealer up, second cards, dealer hole. */
function nextDealTarget(round: DraftRound): DraftHand | "dealer" | null {
  for (const cardCount of [0, 1]) {
    const hand = round.hands.find(
      (candidate) => candidate.cards.length === cardCount,
    );
    if (hand) {
      return hand;
    }
    if (round.dealer.length === cardCount) {
      return "dealer";
    }
  }
  return null;
}

export function revealHoleCard(context: Context, round: DraftRound): void {
  const holeCard = round.dealer[1];
  if (holeCard === undefined) {
    throw new Error("The dealer has no hole card");
  }
  round.holeCardRevealed = true;
  emit(context, { type: "holeCardRevealed", card: holeCard });
}

/** A dealer blackjack ends the round here, with no player turns. */
export function peek(context: Context, round: DraftRound): void {
  const blackjack = isTwoCardTwentyOne(round.dealer);
  emit(context, { type: "dealerPeeked", blackjack });
  if (blackjack) {
    revealHoleCard(context, round);
    settleRound(context, round);
  } else {
    context.state.phase = "playing";
  }
}

function finishDeal(context: Context, round: DraftRound): void {
  for (const hand of round.hands) {
    if (isTwoCardTwentyOne(hand.cards)) {
      hand.status = "natural";
    }
  }
  const upcard = round.dealer[0];
  if (upcard === undefined) {
    throw new Error("The dealer has no upcard");
  }
  if (isAce(upcard) || isTenValue(upcard)) {
    peek(context, round);
  } else {
    context.state.phase = "playing";
  }
}

export function dealStep(context: Context): boolean {
  const { round } = context.state;
  if (round === null) {
    return false;
  }
  const target = nextDealTarget(round);
  if (target === null) {
    finishDeal(context, round);
    return true;
  }
  const card = drawCard(context);
  if (target === "dealer") {
    round.dealer.push(card);
    emit(context, { type: "cardDealt", to: "dealer", card });
  } else {
    target.cards.push(card);
    emit(context, {
      type: "cardDealt",
      to: { seat: target.seat, hand: target.id },
      card,
    });
  }
  return true;
}
