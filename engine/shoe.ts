import type { CardName } from "./cards.ts";

/** Returns a whole number from 0 up to but not including `bound`. */
export type RandomInt = (bound: number) => number;

/** How a host answers a table that needs cards shuffled. */
export type Shuffle = (
  cards: ReadonlyArray<CardName>,
) => ReadonlyArray<CardName>;

/** Fisher-Yates. The host passes its own random source. */
export function shuffleCards(
  cards: ReadonlyArray<CardName>,
  randomInt: RandomInt,
): Array<CardName> {
  const shuffled = [...cards];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    const card = shuffled[index];
    const swapCard = shuffled[swapIndex];
    if (card === undefined || swapCard === undefined) {
      throw new Error(`randomInt(${index + 1}) returned ${swapIndex}`);
    }
    shuffled[index] = swapCard;
    shuffled[swapIndex] = card;
  }
  return shuffled;
}
