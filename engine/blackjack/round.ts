import { dealerStep } from "./dealer.ts";
import { dealStep } from "./deal.ts";
import type { Context } from "./draft.ts";
import { hiLoCount } from "./hand.ts";
import { insuranceStep } from "./insurance.ts";
import { playStep } from "./play.ts";
import type { SeatNumber } from "./rules.ts";

export function startRound(
  context: Context,
  bets: ReadonlyArray<{ seat: SeatNumber; betCents: number }>,
  clearedCards: number,
): void {
  const { state } = context;
  const { shoe } = state;
  state.round = {
    dealer: [],
    holeCardRevealed: false,
    hands: bets.map(({ seat, betCents }, id) => ({
      id,
      seat,
      cards: [],
      betCents,
      fromSplit: false,
      doubled: false,
      drawPending: false,
      status: "waiting",
      settlement: null,
    })),
    insurance: [],
    departedSeats: [],
    clearedCards,
    opensAt: null,
    record: {
      cardsLeft: shoe.cards.length - shoe.dealt,
      hiLoCount: hiLoCount(shoe.cards.slice(0, shoe.dealt)),
      decisions: [],
      departedBalances: {},
    },
  };
  state.phase = "dealing";
}

/** One automatic step. False when the round waits on a player or a timer. */
function step(context: Context): boolean {
  switch (context.state.phase) {
    case "waiting":
    case "betting":
      return false;
    case "insurance":
      return insuranceStep(context);
    case "dealing":
      return dealStep(context);
    case "playing":
      return playStep(context);
    case "dealerPlay":
      return dealerStep(context);
  }
}

/**
 * Runs every automatic step that follows an intent: the deal, the peek, hands
 * that stand on their own, the dealer's draws and settlement. Stops when the
 * round waits on a player, a timer or a shuffle, or ends.
 */
export function advanceRound(context: Context): void {
  const { state } = context;
  while (state.round !== null && state.pendingShuffle === null) {
    if (!step(context)) {
      return;
    }
  }
}
