export const SUITS = ["H", "S", "C", "D"] as const;

export const RANKS = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "T",
  "J",
  "Q",
  "K",
  "A",
] as const;

export type Suit = (typeof SUITS)[number];

export type Rank = (typeof RANKS)[number];

export type CardName = `${Suit}${Rank}`;

export const DECK: ReadonlyArray<CardName> = SUITS.flatMap((suit) =>
  RANKS.map((rank): CardName => `${suit}${rank}`),
);

const DECK_CARDS: ReadonlySet<string> = new Set(DECK);

export function isCardName(value: string): value is CardName {
  return DECK_CARDS.has(value);
}
