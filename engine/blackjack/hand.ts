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

type HandValue = { total: number; soft: boolean };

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

const HI_LO_LOW_VALUES: ReadonlySet<number> = new Set([2, 3, 4, 5, 6]);

/** The Hi-Lo count of these cards: 2 to 6 add one, tens and aces take one off. */
export function hiLoCount(cards: ReadonlyArray<CardName>): number {
  return cards.reduce((count, card) => {
    if (HI_LO_LOW_VALUES.has(cardValue(card))) {
      return count + 1;
    }
    return isTenValue(card) || isAce(card) ? count - 1 : count;
  }, 0);
}

export function handValue(cards: ReadonlyArray<CardName>): HandValue {
  const hardTotal = cards.reduce((sum, card) => sum + cardValue(card), 0);
  const soft =
    cards.some(isAce) && hardTotal + ACE_HIGH_BONUS <= BLACKJACK_TOTAL;
  return { total: soft ? hardTotal + ACE_HIGH_BONUS : hardTotal, soft };
}

export function isTwoCardTwentyOne(cards: ReadonlyArray<CardName>): boolean {
  return cards.length === 2 && handValue(cards).total === BLACKJACK_TOTAL;
}
