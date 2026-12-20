import {
  CENTS_PER_CREDIT,
  SEAT_COUNT,
  tableRulesSchema,
} from "@game/blackjack/rules";

/** Chip values in credits, largest first. A value's layer in chips.ktx2 is its index. */
export const CHIP_DENOMINATIONS = [
  10_000, 5000, 1000, 500, 100, 50, 25, 10, 5, 1,
] as const;
export type ChipDenomination = (typeof CHIP_DENOMINATIONS)[number];

/** Every chip's size, which Blackjack.glb's chip must match. A chip's origin is its base. */
export const CHIP_DIAMETER = 0.39;
export const CHIP_THICKNESS = 0.035;
/** Every value's body colour, one layer each in CHIP_DENOMINATIONS order. */
export const CHIP_TEXTURE_PATH = "/assets/chips/chips.ktx2";

/** Between two stacks side by side. */
export const CHIP_GAP = 0.05;

/** A stack shows at most this many chips. The HUD shows the exact amount. */
export const MAX_CHIPS_PER_STACK = 15;
/** A purse column holds at most this many chips before another starts. */
export const MAX_PURSE_COLUMN = 20;
/** A purse shows at most this many chips. The HUD shows the exact balance. */
export const MAX_PURSE_CHIPS = 70;
/**
 * A purse's top denomination is the largest it holds at least this many of.
 * Twelve keeps the starting balance off a boundary, where a small bet would
 * re-break the whole purse, and the purse within MAX_PURSE_CHIPS.
 */
export const PURSE_TOP_MIN = 12;
/** A purse draws its top denomination and the values just below it, this many in all. */
export const PURSE_DENOMINATIONS = 4;
/** The top denomination's columns. Each one below it takes one. */
export const PURSE_TOP_COLUMNS = 3;

const MAX_HANDS_PER_SEAT = Math.max(
  ...tableRulesSchema.shape.maxSplitHands.options.map((option) => option.value),
);
// Each hand has its bet, a double and a payout, and a seat has an insurance
// stack. Twice that covers stacks still leaving while the next ones arrive.
const STACKS_PER_SEAT = 2 * (MAX_HANDS_PER_SEAT * 3 + 1);
// A purse changing holds its old chips and its new ones for a moment.
const PURSES_PER_SEAT = 2;
export const CHIP_CAPACITY =
  SEAT_COUNT *
  (STACKS_PER_SEAT * MAX_CHIPS_PER_STACK + PURSES_PER_SEAT * MAX_PURSE_CHIPS);

/**
 * The chips for an amount, bottom to top: its whole credits broken largest
 * first, up to MAX_CHIPS_PER_STACK. A fraction of a credit draws no chip.
 */
export function chipStack(
  amountCents: number,
): ReadonlyArray<ChipDenomination> {
  let credits = Math.floor(amountCents / CENTS_PER_CREDIT);
  const stack: Array<ChipDenomination> = [];
  for (const denomination of CHIP_DENOMINATIONS) {
    while (credits >= denomination && stack.length < MAX_CHIPS_PER_STACK) {
      stack.push(denomination);
      credits -= denomination;
    }
  }
  return stack;
}

/** The denomination a chip layer draws. */
export function chipDenomination(layer: number): ChipDenomination {
  const denomination = CHIP_DENOMINATIONS[layer];
  if (denomination === undefined) {
    throw new Error(`No chip denomination has layer ${layer}`);
  }
  return denomination;
}

/** A chip's layer in chips.ktx2. */
export function chipLayerIndex(denomination: ChipDenomination): number {
  return CHIP_DENOMINATIONS.indexOf(denomination);
}

/** How many chips of one denomination a purse holds. */
export type PurseRun = {
  readonly denomination: ChipDenomination;
  readonly chips: number;
};

/**
 * A balance's chips by denomination, largest first: from the largest it
 * holds PURSE_TOP_MIN of, up to PURSE_TOP_COLUMNS columns of it, then the
 * rest broken greedily into the values just below it, PURSE_DENOMINATIONS
 * values in all, up to MAX_PURSE_CHIPS chips. What's left under them, and
 * a fraction of a credit, draws no chip.
 */
export function purseRuns(balanceCents: number): ReadonlyArray<PurseRun> {
  let credits = Math.floor(balanceCents / CENTS_PER_CREDIT);
  const topIndex = CHIP_DENOMINATIONS.findIndex(
    (denomination) => Math.floor(credits / denomination) >= PURSE_TOP_MIN,
  );
  let room = MAX_PURSE_CHIPS;
  const runs: Array<PurseRun> = [];
  const top = topIndex === -1 ? CHIP_DENOMINATIONS.length - 1 : topIndex;
  for (const denomination of CHIP_DENOMINATIONS.slice(
    top,
    top + PURSE_DENOMINATIONS,
  )) {
    const cap =
      runs.length === 0
        ? Math.min(room, PURSE_TOP_COLUMNS * MAX_PURSE_COLUMN)
        : room;
    const chips = Math.min(Math.floor(credits / denomination), cap);
    if (chips > 0) {
      runs.push({ denomination, chips });
      credits -= chips * denomination;
      room -= chips;
    }
  }
  return runs;
}
