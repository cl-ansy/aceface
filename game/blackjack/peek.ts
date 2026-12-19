import { emit } from "./draft.ts";
import type { Context, DraftRound } from "./draft.ts";
import { isTwoCardTwentyOne } from "./hand.ts";
import { settleRound } from "./settlement.ts";
import { HOLE_CARD_INDEX } from "./state.ts";

export function revealHoleCard(context: Context, round: DraftRound): void {
  const holeCard = round.dealer[HOLE_CARD_INDEX];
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
