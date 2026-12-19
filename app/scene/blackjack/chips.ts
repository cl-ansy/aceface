import {
  CENTS_PER_CREDIT,
  SEAT_COUNT,
  tableRulesSchema,
} from "@game/blackjack/rules";

/** Chip values in credits, largest first, as printed on the table pack's chips. */
export const CHIP_DENOMINATIONS = [50, 25, 10, 5, 1] as const;
export type ChipDenomination = (typeof CHIP_DENOMINATIONS)[number];

/** Every chip's size, which Blackjack.glb's chips must match. A chip's origin is its base. */
export const CHIP_DIAMETER = 0.4;
export const CHIP_THICKNESS = 0.03;
/** Between two stacks side by side. */
export const CHIP_GAP = 0.05;

/** A stack shows at most this many chips. The HUD shows the exact amount. */
export const MAX_CHIPS_PER_STACK = 15;
/** A purse column holds at most this many chips before another starts. */
export const MAX_PURSE_COLUMN = 20;
/** A purse shows at most this many chips. The HUD shows the exact balance. */
export const MAX_PURSE_CHIPS = 40;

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

/** The node name of a denomination's chip in Blackjack.glb. */
export function chipMeshName(denomination: ChipDenomination): string {
  return `Chip${denomination}`;
}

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

/** A chip's layer: which instanced mesh draws it. */
export function chipLayerIndex(denomination: ChipDenomination): number {
  return CHIP_DENOMINATIONS.indexOf(denomination);
}

/** How many chips of one denomination a purse holds. */
export type PurseRun = {
  readonly denomination: ChipDenomination;
  readonly chips: number;
};

/**
 * A balance's chips by denomination, largest first: its whole credits broken
 * greedily, up to MAX_PURSE_CHIPS. A fraction of a credit draws no chip.
 */
export function purseRuns(balanceCents: number): ReadonlyArray<PurseRun> {
  let credits = Math.floor(balanceCents / CENTS_PER_CREDIT);
  let room = MAX_PURSE_CHIPS;
  const runs: Array<PurseRun> = [];
  for (const denomination of CHIP_DENOMINATIONS) {
    const chips = Math.min(Math.floor(credits / denomination), room);
    if (chips > 0) {
      runs.push({ denomination, chips });
      credits -= chips * denomination;
      room -= chips;
    }
  }
  return runs;
}
