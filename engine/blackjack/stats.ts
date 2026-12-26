import { BLACKJACK_TOTAL, handValue, isTwoCardTwentyOne } from "./hand.ts";
import { INSURANCE_PAYOUT } from "./rules.ts";
import type { SeatNumber } from "./rules.ts";
import type { HandResult, RoundSummary } from "./state.ts";

export type SeatStats = {
  readonly rounds: number;
  readonly hands: number;
  readonly won: number;
  /** Busts and surrenders included. */
  readonly lost: number;
  readonly pushed: number;
  /** Naturals, whatever they settled as. */
  readonly blackjacks: number;
  readonly busts: number;
  readonly doubles: number;
  readonly splits: number;
  /** Insurance included. */
  readonly wageredCents: number;
  /** Insurance included. */
  readonly netCents: number;
  /** The best round's net, 0 until a round wins. */
  readonly biggestWinCents: number;
};

export type TableStats = {
  readonly rounds: number;
  readonly dealerBlackjacks: number;
  readonly dealerBusts: number;
};

export const NO_SEAT_STATS: SeatStats = {
  rounds: 0,
  hands: 0,
  won: 0,
  lost: 0,
  pushed: 0,
  blackjacks: 0,
  busts: 0,
  doubles: 0,
  splits: 0,
  wageredCents: 0,
  netCents: 0,
  biggestWinCents: 0,
};

export const NO_TABLE_STATS: TableStats = {
  rounds: 0,
  dealerBlackjacks: 0,
  dealerBusts: 0,
};

const OUTCOMES: Readonly<Record<HandResult, "won" | "lost" | "pushed">> = {
  blackjack: "won",
  win: "won",
  evenMoney: "won",
  push: "pushed",
  lose: "lost",
  bust: "lost",
  surrender: "lost",
};

function sum(amounts: ReadonlyArray<number>): number {
  return amounts.reduce((total, amount) => total + amount, 0);
}

/** Insurance never pushes, so what it came to gives its stake. */
export function insuranceStakeCents(netCents: number): number {
  return netCents > 0 ? netCents / INSURANCE_PAYOUT : -netCents;
}

/**
 * Adds a round to the stats of the player at `seat`. A round they had no
 * hand in, or left before it ended, adds nothing.
 */
export function addSeatRound(
  stats: SeatStats,
  summary: RoundSummary,
  seat: SeatNumber,
): SeatStats {
  const hands = summary.hands.filter((hand) => hand.seat === seat);
  if (hands.length === 0 || summary.departedSeats.includes(seat)) {
    return stats;
  }
  const insuranceNets = summary.insurance
    .filter((entry) => entry.seat === seat)
    .map((entry) => entry.netCents);
  const outcomes = hands.map(({ result }) => OUTCOMES[result]);
  const roundNetCents =
    sum(hands.map((hand) => hand.netCents)) + sum(insuranceNets);
  return {
    rounds: stats.rounds + 1,
    hands: stats.hands + hands.length,
    won: stats.won + outcomes.filter((outcome) => outcome === "won").length,
    lost: stats.lost + outcomes.filter((outcome) => outcome === "lost").length,
    pushed:
      stats.pushed + outcomes.filter((outcome) => outcome === "pushed").length,
    blackjacks:
      stats.blackjacks + hands.filter(({ natural }) => natural).length,
    busts: stats.busts + hands.filter(({ result }) => result === "bust").length,
    doubles: stats.doubles + hands.filter(({ doubled }) => doubled).length,
    splits: stats.splits + hands.length - 1,
    wageredCents:
      stats.wageredCents +
      sum(hands.map(({ betCents }) => betCents)) +
      sum(insuranceNets.map(insuranceStakeCents)),
    netCents: stats.netCents + roundNetCents,
    biggestWinCents: Math.max(stats.biggestWinCents, roundNetCents),
  };
}

export function addTableRound(
  stats: TableStats,
  { dealer }: RoundSummary,
): TableStats {
  const blackjack = isTwoCardTwentyOne(dealer);
  const bust = handValue(dealer).total > BLACKJACK_TOTAL;
  return {
    rounds: stats.rounds + 1,
    dealerBlackjacks: stats.dealerBlackjacks + (blackjack ? 1 : 0),
    dealerBusts: stats.dealerBusts + (bust ? 1 : 0),
  };
}
