import { revealHoleCard } from "./peek.ts";
import { emit } from "./draft.ts";
import type { Context } from "./draft.ts";
import { handValue } from "./hand.ts";
import type { HandValue } from "./hand.ts";
import type { TableRules } from "./rules.ts";
import { settleRound } from "./settlement.ts";
import { drawCard } from "./shoe.ts";

const DEALER_STANDS_ON = 17;

export function dealerDraws(
  { total, soft }: HandValue,
  rules: Pick<TableRules, "dealerHitsSoft17">,
): boolean {
  return (
    total < DEALER_STANDS_ON ||
    (total === DEALER_STANDS_ON && soft && rules.dealerHitsSoft17)
  );
}

export function dealerStep(context: Context): boolean {
  const { state } = context;
  const { round } = state;
  if (round === null) {
    return false;
  }
  if (!round.holeCardRevealed) {
    revealHoleCard(context, round);
    return true;
  }
  // A busted, surrendered, even money or natural hand's result can't change,
  // so with none of the others left the dealer draws nothing.
  const hasLiveHand = round.hands.some((hand) => hand.status === "stood");
  if (hasLiveHand && dealerDraws(handValue(round.dealer), state.rules)) {
    const card = drawCard(context);
    if (card === null) {
      return true;
    }
    round.dealer.push(card);
    emit(context, { type: "cardDealt", to: "dealer", card, faceDown: false });
    return true;
  }
  settleRound(context, round);
  return true;
}
