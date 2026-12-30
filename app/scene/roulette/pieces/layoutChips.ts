import { atom } from "jotai";

import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";
import { SEAT_NUMBERS, spotCreditCents, SPOTS } from "@aceface/engine/roulette";
import type {
  Bets,
  Pocket,
  PublicView,
  RoundSummary,
  SeatNumber,
} from "@aceface/engine/roulette";

import { spotPoint } from "@/lib/rouletteSpots";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { CHIP_THICKNESS } from "@/scene/common/meshes/chipModel";
import {
  displayedRouletteViewAtom,
  isWatchingWheelAtom,
  stakeCents,
  yourSeatAtom,
} from "@/state/rouletteAtoms";
import { layoutBetsAtom } from "@/state/rouletteBets";

/** A chip's share of its full size, at which one on a number clears one on its line. */
export const LAYOUT_CHIP_SCALE = 2 / 3;
/** How far everyone else's chips stand from the middle of the spot, which is yours. */
const OTHERS_OFFSET = 0.09;
const SEAT_ANGLE = Math.PI / 4;
const CHIP_REST_Y = ROULETTE_TABLE.felt.y + 0.004;
const CHIP_RISE = CHIP_THICKNESS * LAYOUT_CHIP_SCALE;
// Two spots' chips can overlap, and at one height they'd flicker.
const SEAT_LIFT = 0.0004;
const SPOT_LIFT = 0.00002;
const THOUSAND = 1000;
const TENTHS = 10;

type Place = { readonly x: number; readonly y: number; readonly z: number };

/** One player's bet on one spot, whatever it comes to. */
export type LayoutChip = Place & {
  readonly seat: SeatNumber;
  readonly spotId: string;
  /** Whether it lies on the felt and not on another chip. */
  readonly isLowest: boolean;
};

/** What a chip of yours says: what's down, or what it won. */
export type SpotAmount = Place & {
  readonly seat: SeatNumber;
  readonly spotId: string;
  readonly text: string;
  readonly isWin: boolean;
};

export type LayoutChips = {
  readonly chips: ReadonlyArray<LayoutChip>;
  readonly amounts: ReadonlyArray<SpotAmount>;
};

type SeatBets = { readonly seat: SeatNumber; readonly bets: Bets };

/** The bets to draw, and the number that has already swept the losing ones. */
type Shown = {
  readonly seats: ReadonlyArray<SeatBets>;
  readonly sweptBy: Pocket | null;
};

/** An amount short enough for a chip, rounded down: "250", "1.2K" or "10K". */
export function shortAmount(cents: number): string {
  const credits = Math.floor(cents / CENTS_PER_CREDIT);
  return credits < THOUSAND
    ? String(credits)
    : `${Math.floor((credits * TENTHS) / THOUSAND) / TENTHS}K`;
}

/** The last round while its bets are still what shows: until it's cleared, the next window opens or you place a chip. */
export function roundOnFelt(
  { round, phase, lastRound }: PublicView,
  yourBets: Bets,
): RoundSummary | null {
  const isNextWindow = phase === "betting" || stakeCents(yourBets) > 0;
  return round === null && !isNextWindow ? lastRound : null;
}

function shownBets(
  view: PublicView,
  yourSeat: SeatNumber | null,
  yourBets: Bets,
  isWatchingWheel: boolean,
): Shown {
  const lastRound = roundOnFelt(view, yourBets);
  if (lastRound !== null) {
    return {
      seats: lastRound.seats,
      sweptBy: isWatchingWheel ? null : lastRound.pocket,
    };
  }
  return {
    seats: SEAT_NUMBERS.map((seat) => ({
      seat,
      bets: seat === yourSeat ? yourBets : (view.seats[seat]?.bets ?? {}),
    })),
    sweptBy: null,
  };
}

/**
 * Every chip on the layout and your amounts. Each seat stands to its own side
 * of a spot, one on another in seat order, with yours in the middle on top.
 */
export function layoutChips(
  view: PublicView,
  yourSeat: SeatNumber | null,
  yourBets: Bets,
  isWatchingWheel: boolean,
): LayoutChips {
  const { seats, sweptBy } = shownBets(
    view,
    yourSeat,
    yourBets,
    isWatchingWheel,
  );
  const yoursLast = seats.toSorted(
    (a, b) =>
      Number(a.seat === yourSeat) - Number(b.seat === yourSeat) ||
      a.seat - b.seat,
  );
  const chips: Array<LayoutChip> = [];
  const amounts: Array<SpotAmount> = [];
  for (const [spotIndex, spot] of SPOTS.entries()) {
    if (sweptBy !== null && !spot.pockets.includes(sweptBy)) {
      continue;
    }
    const { x, z } = spotPoint(spot.id);
    const down = yoursLast.flatMap(({ seat, bets }) => {
      const cents = bets[spot.id] ?? 0;
      return cents > 0 ? [{ seat, cents }] : [];
    });
    for (const [height, { seat, cents }] of down.entries()) {
      const isYours = seat === yourSeat;
      const angle = (seat - 1) * SEAT_ANGLE;
      const place = {
        x: isYours ? x : x + Math.cos(angle) * OTHERS_OFFSET,
        y:
          CHIP_REST_Y +
          height * CHIP_RISE +
          seat * SEAT_LIFT +
          spotIndex * SPOT_LIFT,
        z: isYours ? z : z + Math.sin(angle) * OTHERS_OFFSET,
      };
      chips.push({ ...place, seat, spotId: spot.id, isLowest: height === 0 });
      if (isYours) {
        const wonCents =
          sweptBy === null
            ? null
            : spotCreditCents(spot.id, cents, sweptBy) - cents;
        amounts.push({
          ...place,
          seat,
          spotId: spot.id,
          text:
            wonCents === null
              ? shortAmount(cents)
              : `+${shortAmount(wonCents)}`,
          isWin: wonCents !== null,
        });
      }
    }
  }
  return { chips, amounts };
}

const NO_CHIPS: LayoutChips = { chips: [], amounts: [] };

/** What stands on the felt, from the view the scene shows, which has no number before the ball lands. */
export const layoutChipsAtom = atom((get): LayoutChips => {
  const view = get(displayedRouletteViewAtom);
  return view === null
    ? NO_CHIPS
    : layoutChips(
        view,
        get(yourSeatAtom),
        get(layoutBetsAtom),
        get(isWatchingWheelAtom),
      );
});
