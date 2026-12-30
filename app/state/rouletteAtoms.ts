import { atom } from "jotai";

import { roulette } from "@aceface/engine/roulette";
import type {
  Bets,
  Pocket,
  PublicView,
  SeatNumber,
  TableView,
} from "@aceface/engine/roulette";

import type { Timeline } from "@/scene/roulette/timeline/timeline";
import type { GameAtoms } from "@/state/games";
import { isTableShownAtom } from "@/state/lobbyScene";

/** The latest view the table sent. It has the number while the ball still rolls. */
export const latestRouletteViewAtom = atom<TableView | null>(null);

/** The view as of the last event the scene has finished showing. */
export const displayedRouletteViewAtom = atom<PublicView | null>(null);

/** What plays the table's events in the scene, or null while no connection is bound. */
export const rouletteTimelineAtom = atom<Timeline | null>(null);

const NO_POCKETS: ReadonlyArray<Pocket> = [];

/** The table's last numbers the scene has shown, newest first, from before you arrived too. */
export const pastPocketsAtom = atom(
  (get) => get(displayedRouletteViewAtom)?.pastPockets ?? NO_POCKETS,
);

/** Your seat in the last round the scene has shown, or null if you had none. Whoever has that seat now can be someone else. */
export const lastRoundSeatAtom = atom<SeatNumber | null>(null);

/** Whether a spin has you at the wheel, from the roll until a moment after the ball lands. Where the camera is can be your own choice, `isWheelInViewAtom`. */
export const isWatchingWheelAtom = atom(false);

/** What you've chosen to look at, or null to follow the spin. */
export const viewChoiceAtom = atom<"wheel" | "layout" | null>(null);

/** Whether the camera looks at the wheel, and not at the layout. */
export const isWheelInViewAtom = atom((get) => {
  const choice = get(viewChoiceAtom);
  return choice === null ? get(isWatchingWheelAtom) : choice === "wheel";
});

/** Looks at the layout from the wheel, or at the wheel from the layout. */
export const switchViewAtom = atom(null, (get, set) => {
  if (!get(isTableShownAtom)) {
    return;
  }
  const isRolling = (get(displayedRouletteViewAtom)?.round ?? null) !== null;
  if (!get(isWheelInViewAtom)) {
    set(viewChoiceAtom, isRolling ? null : "wheel");
  } else if (isRolling) {
    set(viewChoiceAtom, "layout");
  } else {
    set(viewChoiceAtom, null);
    set(isWatchingWheelAtom, false);
  }
});

/** The seq the last update that locked bets ended at. Betting opens again once the scene has shown it. */
export const spinSeqAtom = atom(0);

/** Whether bets are locked, from the moment the table says so until the ball lands. The scene can still be showing the wheel's last spin as they lock. */
export const areBetsLockedAtom = atom((get) => {
  const view = get(displayedRouletteViewAtom);
  return view !== null && (view.round !== null || view.seq < get(spinSeqAtom));
});

/** Whether a spin has the screen, from the lock until a moment after the ball lands, wherever the camera is. Betting opens again as it lands. */
export const isSpinOnScreenAtom = atom(
  (get) => get(areBetsLockedAtom) || get(isWatchingWheelAtom),
);

/** What these bets come to. */
export function stakeCents(bets: Bets): number {
  return Object.values(bets).reduce((sum, cents) => sum + cents, 0);
}

/** What's down at a seat, or nothing when it's empty. */
export function seatStakeCents(
  view: PublicView | null,
  seat: SeatNumber,
): number {
  return stakeCents(view?.seats[seat]?.bets ?? {});
}

/** The seat you hold, or null. */
export const yourSeatAtom = atom(
  (get) => get(latestRouletteViewAtom)?.you?.seats[0]?.seat ?? null,
);

/** Where the ball last landed, and what it came to for you, or null if you had nothing down. */
export type LastSpin = {
  readonly pocket: Pocket;
  readonly netCents: number | null;
};

/** The last spin the scene has shown, until it's cleared or bets lock again. */
export const lastSpinAtom = atom((get): LastSpin | null => {
  const lastRound = get(displayedRouletteViewAtom)?.lastRound ?? null;
  if (lastRound === null) {
    return null;
  }
  const seat = get(lastRoundSeatAtom);
  const yours = lastRound.seats.find((each) => each.seat === seat);
  return { pocket: lastRound.pocket, netCents: yours?.netCents ?? null };
});

/**
 * Whether you have a bet down, or still have one on screen. The table pays a
 * spin as the ball starts, so the latest view alone would give it away.
 */
const hasBetOutAtom = atom((get) => {
  const seat = get(yourSeatAtom);
  return (
    seat !== null &&
    (seatStakeCents(get(latestRouletteViewAtom), seat) > 0 ||
      seatStakeCents(get(displayedRouletteViewAtom), seat) > 0)
  );
});

/** Whether the table would lend you a marker at your seat: nothing down, and too little to sit with. */
const isSeatBrokeAtom = atom((get) => {
  const view = get(latestRouletteViewAtom);
  const seat = get(yourSeatAtom);
  const balanceCents =
    seat === null ? undefined : view?.seats[seat]?.balanceCents;
  return (
    view !== null &&
    seat !== null &&
    balanceCents !== undefined &&
    seatStakeCents(view, seat) === 0 &&
    roulette.sitRejection(view.rules, [], balanceCents) !== null
  );
});

export const ROULETTE_GAME_ATOMS: GameAtoms<TableView> = {
  latestView: latestRouletteViewAtom,
  displayedView: displayedRouletteViewAtom,
  hasBetOut: hasBetOutAtom,
  isSeatBroke: isSeatBrokeAtom,
  isBallRolling: areBetsLockedAtom,
  isSpinOnScreen: isSpinOnScreenAtom,
};
