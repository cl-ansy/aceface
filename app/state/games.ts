import type { Atom } from "jotai";

import type { BlackjackTypes } from "@/connection/blackjack";
import type { RouletteTypes } from "@/connection/roulette";

/** Every game a page can play. */
export type AnyGame = BlackjackTypes | RouletteTypes;

/** What the atoms every game shares read of a view. */
export type GameView = {
  readonly seq: number;
  /** Null between rounds. */
  readonly round: object | null;
  readonly rules: { readonly minBetCents: number };
  readonly seats: Readonly<
    Partial<Record<number, { readonly balanceCents: number }>>
  >;
  /** Null while you hold no seat. */
  readonly you: {
    readonly seats: ReadonlyArray<HeldSeat>;
  } | null;
};

/** A seat of yours, with the types of the actions the table takes from it now. */
export type HeldSeat = {
  readonly seat: AnyGame["seat"];
  readonly actions: ReadonlyArray<string>;
};

/** A view without what's yours, as the scene shows it. */
export type PublicViewOf<View> = View extends unknown
  ? Omit<View, "you">
  : never;

/** The atoms a game keeps for the ones every game shares, all of them to read. */
export type GameAtoms<View = GameView> = {
  /** The latest view the table sent. */
  readonly latestView: Atom<View | null>;
  /** The view as of the last event the scene has finished showing. */
  readonly displayedView: Atom<PublicViewOf<View> | null>;
  /** Whether a bet of yours keeps you in your seat. */
  readonly hasBetOut: Atom<boolean>;
  /** Whether the table would lend you a marker at your seat. */
  readonly isSeatBroke: Atom<boolean>;
  /** Whether a ball keeps everyone in their seat until it lands. Left out by a game without one. */
  readonly isBallRolling?: Atom<boolean>;
  /** Whether a spin has the screen, until a moment after its ball lands. Left out by a game without one. */
  readonly isSpinOnScreen?: Atom<boolean>;
};
