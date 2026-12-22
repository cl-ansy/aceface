import { UP_CARD_VALUES } from "@aceface/engine/blackjack";
import type { ChartCell, ChartRow, ChartSpot } from "@aceface/engine/blackjack";

import { PLAY_ACTION_KEYS } from "@/scene/blackjack/actions/actionSlots";

const ACE = 1;

export function cardLabel(value: number): string {
  return value === ACE ? "A" : String(value);
}

/** "13–14" for totals, "8,8" for a pair. */
export function rowLabel({ kind, values }: ChartRow): string {
  const [first, last] = [values.at(0) ?? 0, values.at(-1) ?? 0];
  if (kind === "pair") {
    return `${cardLabel(first)},${cardLabel(first)}`;
  }
  return first === last ? String(first) : `${first}–${last}`;
}

/** The move's key, then the fallback's in lower case, such as "Dh". */
export function cellCode({ move, otherwise }: ChartCell): string {
  return (
    PLAY_ACTION_KEYS[move] +
    (otherwise === null ? "" : PLAY_ACTION_KEYS[otherwise].toLowerCase())
  );
}

/** Whether a row's cell for an up card is the one your hand is on. */
export function isSpot(
  spot: ChartSpot | null,
  row: ChartRow,
  upCardIndex: number,
): boolean {
  return (
    spot !== null &&
    spot.hand.kind === row.kind &&
    row.values.includes(spot.hand.value) &&
    UP_CARD_VALUES[upCardIndex] === spot.upCardValue
  );
}
