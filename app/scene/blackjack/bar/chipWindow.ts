import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";
import type { SeatNumber, TableRules } from "@aceface/engine/blackjack";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import type { ChipDenomination } from "@/lib/chips";
import { ceilingCents } from "@/scene/blackjack/bar/betChips";
import type { BetChips } from "@/scene/blackjack/bar/betChips";

/** The chip buttons the bet panel shows at once. */
export const CHIP_WINDOW_SIZE = 5;

type Limits = Pick<TableRules, "minBetCents" | "maxBetCents">;

/** The values a bet at this table can use, largest first: none under its minimum or over its maximum. */
export function allowedValues(rules: Limits): ReadonlyArray<ChipDenomination> {
  return CHIP_DENOMINATIONS.filter((credits) => {
    const cents = credits * CENTS_PER_CREDIT;
    return (
      cents >= rules.minBetCents &&
      (rules.maxBetCents === null || cents <= rules.maxBetCents)
    );
  });
}

/** The chip buttons on show, smallest first, and the values to slide to either way. */
export type ChipWindow = {
  readonly values: ReadonlyArray<ChipDenomination>;
  /** Its largest value, which says where it stands. */
  readonly top: ChipDenomination | null;
  /** The top to slide to for larger values, null at the table's largest. */
  readonly larger: ChipDenomination | null;
  /** The top to slide to for smaller values, null at the table's smallest. */
  readonly smaller: ChipDenomination | null;
};

/**
 * Five of the table's values from `top` down, as far as they go. With no
 * top yet, as when you sit down, it starts from the largest value you can
 * bet with four below it, or the five smallest when there aren't four
 * below. It holds its place whatever the balance does, except that while
 * you're placing a bet and none of its values fits what you can bet, it
 * drops to the highest five that has one. During a round the stake is off
 * the balance, so it never drops then.
 */
export function chipWindow(
  rules: Limits,
  balanceCents: number,
  top: ChipDenomination | null,
  placingBet: boolean,
): ChipWindow {
  const allowed = allowedValues(rules);
  const lastTop = Math.max(0, allowed.length - CHIP_WINDOW_SIZE);
  const ceiling = ceilingCents(rules, balanceCents);
  const fitting = allowed.findIndex(
    (credits) => credits * CENTS_PER_CREDIT <= ceiling,
  );
  const held = top === null ? -1 : allowed.indexOf(top);
  const start =
    held === -1 ? Math.min(fitting === -1 ? lastTop : fitting, lastTop) : held;
  const lowestFitting = fitting - (CHIP_WINDOW_SIZE - 1);
  const stranded = placingBet && fitting !== -1 && start < lowestFitting;
  const index = Math.min(stranded ? lowestFitting : start, lastTop);
  return {
    values: allowed.slice(index, index + CHIP_WINDOW_SIZE).toReversed(),
    top: allowed[index] ?? null,
    larger: allowed[index - 1] ?? null,
    smaller: index < lastTop ? (allowed[index + 1] ?? null) : null,
  };
}

/** Where the bet panel's chips stand for the seat you sat down at. */
export type HeldWindow = {
  readonly seat: SeatNumber;
  readonly top: ChipDenomination | null;
  /** The balance it was swiped to this place at. Unset where the arrows or the balance put it. */
  readonly swipedAtCents?: number;
};

/**
 * The bet panel's chips for your seat, and where to hold them until the
 * next render. They keep their place across rounds and start again from
 * the balance at a new seat. They start, and drop to fit the balance,
 * only while you're placing a bet, so a stake on the table or a bet still
 * landing, already off the latest balance, can't set them. A place you
 * swiped to doesn't drop until the balance changes, or the row would pull
 * back under your finger.
 */
export function heldChipWindow(
  held: HeldWindow | null,
  seat: SeatNumber | null,
  rules: Limits,
  balanceCents: number,
  placingBet: boolean,
): { readonly row: ChipWindow | null; readonly held: HeldWindow | null } {
  if (seat === null) {
    return { row: null, held: null };
  }
  const isHeld = held?.seat === seat;
  const row = chipWindow(
    rules,
    balanceCents,
    isHeld ? held.top : null,
    placingBet && !(isHeld && held.swipedAtCents === balanceCents),
  );
  if (!isHeld && !placingBet) {
    return { row, held };
  }
  const stays = isHeld && held.top === row.top;
  return { row, held: stays ? held : { seat, top: row.top } };
}

/** How many of the bet's chips the window doesn't show, past each of its ends. */
export function chipsBeyond(
  chips: BetChips,
  shown: ReadonlyArray<ChipDenomination>,
): { readonly smaller: number; readonly larger: number } {
  const smallest = Math.min(...shown);
  const largest = Math.max(...shown);
  return {
    smaller: chips.filter((chip) => chip < smallest).length,
    larger: chips.filter((chip) => chip > largest).length,
  };
}
