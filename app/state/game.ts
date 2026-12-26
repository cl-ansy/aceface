import { atom } from "jotai";
import type { Atom } from "jotai";

import type { GameView, HeldSeat, PublicViewOf } from "@/state/games";
import { awaitedSeqAtom } from "@/state/table";
import {
  displayedViewAtom,
  hasBetOutAtom,
  isSeatBrokeAtom,
  tableViewAtom,
} from "@/state/tableViews";

/** What the atoms every game shares read of the game this page plays. */
export type GameAtoms = {
  /** The latest view the table sent. */
  readonly latestView: Atom<GameView | null>;
  /** The view as of the last event the scene has finished showing. */
  readonly displayedView: Atom<PublicViewOf<GameView> | null>;
  /** Whether a bet of yours keeps you in your seat. */
  readonly hasBetOut: Atom<boolean>;
  /** Whether the table would lend you a marker at your seat. */
  readonly isSeatBroke: Atom<boolean>;
};

export const gameAtom = atom<GameAtoms>({
  latestView: tableViewAtom,
  displayedView: displayedViewAtom,
  hasBetOut: hasBetOutAtom,
  isSeatBroke: isSeatBrokeAtom,
});

/**
 * Whether the scene shows everything that's happened to you. Other seats'
 * chips and cards can still be landing.
 */
export const caughtUpAtom = atom((get) => {
  const { latestView, displayedView } = get(gameAtom);
  const latest = get(latestView);
  const displayed = get(displayedView);
  return (
    latest !== null &&
    displayed !== null &&
    displayed.seq >= (get(awaitedSeqAtom) ?? latest.seq)
  );
});

/** The seat you hold, whatever the game: the one the controls act for. */
export const heldSeatAtom = atom(
  (get): HeldSeat | null =>
    get(get(gameAtom).latestView)?.you?.seats[0] ?? null,
);

/**
 * The seat you sit at: undefined until the table's first view, and null for
 * a spectator. A number, so it only notifies when you move seats.
 */
export const yourSeatAtom = atom((get) => {
  return get(get(gameAtom).latestView) === null
    ? undefined
    : (get(heldSeatAtom)?.seat ?? null);
});

/** Your balance as the table holds it, for limits on what you can send. */
export const latestBalanceCentsAtom = atom((get) => {
  const view = get(get(gameAtom).latestView);
  const you = get(heldSeatAtom);
  return (you && view?.seats[you.seat]?.balanceCents) ?? null;
});
