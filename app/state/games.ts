import type { BlackjackTypes } from "@/connection/blackjack";

/** Every game a page can play. */
export type AnyGame = BlackjackTypes;

/** What the atoms every game shares read of a view. */
export type GameView = {
  readonly seq: number;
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
