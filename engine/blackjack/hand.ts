import { RANKS, SUITS } from "../cards.ts";
import type { CardName, Rank } from "../cards.ts";

export const BLACKJACK_TOTAL = 21;

const ACE_HIGH_BONUS = 10;
const TEN_VALUE = 10;

const RANK_VALUES: Readonly<Record<Rank, number>> = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  T: 10,
  J: 10,
  Q: 10,
  K: 10,
  A: 1,
};

const CARD_VALUES: ReadonlyMap<CardName, number> = new Map(
  SUITS.flatMap((suit) =>
    RANKS.map((rank): [CardName, number] => [
      `${suit}${rank}`,
      RANK_VALUES[rank],
    ]),
  ),
);

export type HandValue = { total: number; soft: boolean };

/** An ace counts 1 here; `handValue` decides when it counts 11. */
export function cardValue(card: CardName): number {
  const value = CARD_VALUES.get(card);
  if (value === undefined) {
    throw new Error(`Not a card: ${card}`);
  }
  return value;
}

export function isAce(card: CardName): boolean {
  return card.endsWith("A");
}

export function isTenValue(card: CardName): boolean {
  return cardValue(card) === TEN_VALUE;
}

/** `hardTotal` counts every ace as 1. */
export function valueFromHardTotal(
  hardTotal: number,
  hasAce: boolean,
): HandValue {
  const soft = hasAce && hardTotal + ACE_HIGH_BONUS <= BLACKJACK_TOTAL;
  return { total: soft ? hardTotal + ACE_HIGH_BONUS : hardTotal, soft };
}

export function handValue(cards: ReadonlyArray<CardName>): HandValue {
  const hardTotal = cards.reduce((sum, card) => sum + cardValue(card), 0);
  return valueFromHardTotal(hardTotal, cards.some(isAce));
}

export function isTwoCardTwentyOne(cards: ReadonlyArray<CardName>): boolean {
  return cards.length === 2 && handValue(cards).total === BLACKJACK_TOTAL;
}
