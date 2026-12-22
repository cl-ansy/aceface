import type { TableRules } from "./rules.ts";

/** A hand's total, or for a pair the value of one of its cards. An ace counts 1. */
export type ChartHand = {
  readonly kind: "hard" | "soft" | "pair";
  readonly value: number;
};

/** The hands that play alike, then a code for each of `UP_CARD_VALUES`. */
export type PublishedRow = readonly [
  kind: ChartHand["kind"],
  values: ReadonlyArray<number>,
  codes: string,
];

type StrategyChart = ReadonlyArray<PublishedRow>;

/** The dealer's up cards in a chart's order, the ace last. */
export const UP_CARD_VALUES: ReadonlyArray<number> = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 1,
];

/** Pairs the charts have no row for, since they always play as their total. */
export const NEVER_SPLIT_VALUES: ReadonlyArray<number> = [5, 10];

const PAIR_VALUES: ReadonlyArray<number> = [2, 3, 4, 6, 7, 8, 9, 1];

function pairRows(codes: ReadonlyArray<string>): StrategyChart {
  return codes.map((row, index) => [
    "pair",
    PAIR_VALUES.slice(index, index + 1),
    row,
  ]);
}

/*
  Wizard of Odds' charts, copied from the images on
  https://wizardofodds.com/games/blackjack/strategy/1-deck/, 2-decks/ and
  4-decks/ in their own codes: Dh doubles or else hits, Ds doubles or else
  stands, and Rh, Rs and Rp surrender or else hit, stand or split. Ph, Pd and
  Ps split only if the hands can double after it, and Pr is the 2-deck
  chart's Rp, which surrenders only if they can't. Soft 12 is a pair of aces
  that can't split, which the pages give in words.
*/
const ONE_DECK_S17: StrategyChart = [
  ["hard", [4, 5, 6, 7], "H H H H H H H H H H"],
  ["hard", [8], "H H H Dh Dh H H H H H"],
  ["hard", [9], "Dh Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14, 15], "S S S S S H H H H H"],
  ["hard", [16], "S S S S S H H H Rh Rh"],
  ["hard", [17, 18, 19, 20], "S S S S S S S S S S"],
  ["soft", [12], "H H H Dh Dh H H H H H"],
  ["soft", [13, 14, 15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "Dh Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "S Ds Ds Ds Ds S S H H S"],
  ["soft", [19], "S S S S Ds S S S S S"],
  ["soft", [20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph P P P P P H H H H",
    "Ph Ph P P P P Ph H H H",
    "H H Ph Pd Pd H H H H H",
    "P P P P P Ph H H H H",
    "P P P P P P Ph H Rs H",
    "P P P P P P P P P P",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

const ONE_DECK_H17: StrategyChart = [
  ["hard", [4, 5, 6, 7], "H H H H H H H H H H"],
  ["hard", [8], "H H H Dh Dh H H H H H"],
  ["hard", [9], "Dh Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15], "S S S S S H H H H Rh"],
  ["hard", [16], "S S S S S H H H Rh Rh"],
  ["hard", [17], "S S S S S S S S S Rs"],
  ["hard", [18, 19, 20], "S S S S S S S S S S"],
  ["soft", [12], "H H H Dh Dh H H H H H"],
  ["soft", [13, 14, 15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "Dh Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "S Ds Ds Ds Ds S S H H H"],
  ["soft", [19], "S S S S Ds S S S S S"],
  ["soft", [20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph P P P P P H H H H",
    "Ph Ph P P P P Ph H H H",
    "H H Ph Pd Pd H H H H H",
    "P P P P P Ph H H H H",
    "P P P P P P Ph H Rs Rh",
    "P P P P P P P P P P",
    "P P P P P S P P S Ps",
    "P P P P P P P P P P",
  ]),
];

const TWO_DECKS_S17: StrategyChart = [
  ["hard", [4, 5, 6, 7, 8], "H H H H H H H H H H"],
  ["hard", [9], "Dh Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15], "S S S S S H H H Rh H"],
  ["hard", [16], "S S S S S H H H Rh Rh"],
  ["hard", [17, 18, 19, 20], "S S S S S S S S S S"],
  ["soft", [12], "H H H Dh Dh H H H H H"],
  ["soft", [13, 14], "H H H Dh Dh H H H H H"],
  ["soft", [15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "H Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "S Ds Ds Ds Ds S S H H H"],
  ["soft", [19, 20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph Ph P P P P H H H H",
    "Ph Ph P P P P H H H H",
    "H H H Ph Ph H H H H H",
    "P P P P P Ph H H H H",
    "P P P P P P Ph H H H",
    "P P P P P P P P P P",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

const TWO_DECKS_H17: StrategyChart = [
  ["hard", [4, 5, 6, 7, 8], "H H H H H H H H H H"],
  ["hard", [9], "Dh Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15, 16], "S S S S S H H H Rh Rh"],
  ["hard", [17], "S S S S S S S S S Rs"],
  ["hard", [18, 19, 20], "S S S S S S S S S S"],
  ["soft", [12], "H H H Dh Dh H H H H H"],
  ["soft", [13], "H H H Dh Dh H H H H H"],
  ["soft", [14, 15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "H Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "Ds Ds Ds Ds Ds S S H H H"],
  ["soft", [19], "S S S S Ds S S S S S"],
  ["soft", [20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph Ph P P P P H H H H",
    "Ph Ph P P P P H H H H",
    "H H H Ph Ph H H H H H",
    "P P P P P Ph H H H H",
    "P P P P P P Ph H H H",
    "P P P P P P P P P Pr",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

const FOUR_TO_EIGHT_DECKS_S17: StrategyChart = [
  ["hard", [4, 5, 6, 7, 8], "H H H H H H H H H H"],
  ["hard", [9], "H Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh H"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15], "S S S S S H H H Rh H"],
  ["hard", [16], "S S S S S H H Rh Rh Rh"],
  ["hard", [17, 18, 19, 20], "S S S S S S S S S S"],
  ["soft", [12], "H H H H Dh H H H H H"],
  ["soft", [13, 14], "H H H Dh Dh H H H H H"],
  ["soft", [15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "H Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "S Ds Ds Ds Ds S S H H H"],
  ["soft", [19, 20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph Ph P P P P H H H H",
    "Ph Ph P P P P H H H H",
    "H H H Ph Ph H H H H H",
    "Ph P P P P H H H H H",
    "P P P P P P H H H H",
    "P P P P P P P P P P",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

const FOUR_TO_EIGHT_DECKS_H17: StrategyChart = [
  ["hard", [4, 5, 6, 7, 8], "H H H H H H H H H H"],
  ["hard", [9], "H Dh Dh Dh Dh H H H H H"],
  ["hard", [10], "Dh Dh Dh Dh Dh Dh Dh Dh H H"],
  ["hard", [11], "Dh Dh Dh Dh Dh Dh Dh Dh Dh Dh"],
  ["hard", [12], "H H S S S H H H H H"],
  ["hard", [13, 14], "S S S S S H H H H H"],
  ["hard", [15], "S S S S S H H H Rh Rh"],
  ["hard", [16], "S S S S S H H Rh Rh Rh"],
  ["hard", [17], "S S S S S S S S S Rs"],
  ["hard", [18, 19, 20], "S S S S S S S S S S"],
  ["soft", [12], "H H H H Dh H H H H H"],
  ["soft", [13, 14], "H H H Dh Dh H H H H H"],
  ["soft", [15, 16], "H H Dh Dh Dh H H H H H"],
  ["soft", [17], "H Dh Dh Dh Dh H H H H H"],
  ["soft", [18], "Ds Ds Ds Ds Ds S S H H H"],
  ["soft", [19], "S S S S Ds S S S S S"],
  ["soft", [20], "S S S S S S S S S S"],
  ...pairRows([
    "Ph Ph P P P P H H H H",
    "Ph Ph P P P P H H H H",
    "H H H Ph Ph H H H H H",
    "Ph P P P P H H H H H",
    "P P P P P P H H H H",
    "P P P P P P P P P Rp",
    "P P P P P S P P S S",
    "P P P P P P P P P P",
  ]),
];

/** The published chart for a table's deck count and soft 17 rule. */
export function publishedChart({
  deckCount,
  dealerHitsSoft17,
}: TableRules): StrategyChart {
  switch (deckCount) {
    case 1:
      return dealerHitsSoft17 ? ONE_DECK_H17 : ONE_DECK_S17;
    case 2:
      return dealerHitsSoft17 ? TWO_DECKS_H17 : TWO_DECKS_S17;
    case 4:
    case 6:
    case 8:
      return dealerHitsSoft17
        ? FOUR_TO_EIGHT_DECKS_H17
        : FOUR_TO_EIGHT_DECKS_S17;
  }
}
