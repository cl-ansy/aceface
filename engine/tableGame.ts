import type { ZodType } from "zod";

import type { RandomInt } from "./shoe.ts";

/** What a host reads of a table's state. The rest is the game's, and all of it is plain JSON, since a host stores it. */
export type GameState<Seat extends number> = {
  readonly rules: unknown;
  /** The last event's seq, which every view carries. It only goes up. */
  readonly seq: number;
  /** The one timer a host keeps. Once `at` passes, it sends `timerExpired` with the `id`. */
  readonly nextDeadline: { readonly id: number; readonly at: number } | null;
  readonly round: {
    /**
     * Each seat someone left while it had a hand in the round, even a settled
     * one or one that wasn't theirs, so a seat can repeat. Any settlement still
     * to come is for whoever held the seat when bets locked.
     */
    readonly departedSeats: ReadonlyArray<Seat>;
  } | null;
};

export type GameEvent = { readonly type: string; readonly seq: number };

/** What a seated player sends. The host adds the seat. */
export type GameAction = { readonly type: string };

/** A player's action at their seat, or what only the host sends. */
export type GameIntent<Seat extends number, Action extends GameAction> =
  | (Action & { readonly seat: Seat })
  | {
      readonly type: "join";
      readonly seat: Seat;
      readonly balanceCents: number;
    }
  | {
      readonly type: "credit";
      readonly seat: Seat;
      readonly amountCents: number;
    }
  | { readonly type: "timerExpired"; readonly deadlineId: number };

type GameResult<State, Event, Reason extends string> =
  | {
      readonly kind: "applied";
      readonly state: State;
      readonly events: ReadonlyArray<Event>;
    }
  | { readonly kind: "rejected"; readonly reason: Reason };

/**
 * Money between a seat and a wallet. A `buyIn` starts the player's time in the
 * seat and a `cashOut` ends it, even one of nothing. A `settlement` pays
 * whoever held the seat when bets locked, not whoever holds it now, since
 * someone else can sit there before the round ends.
 */
export type WalletChange<Seat extends number> = {
  readonly kind: "buyIn" | "cashOut" | "settlement";
  readonly seat: Seat;
  /** What the wallet gains, so a `buyIn` is negative. */
  readonly cents: number;
};

export type RoundResult<Seat extends number, HandRow = unknown> = {
  /** The game's own record of the round, plain JSON that hides nothing. */
  readonly summary: unknown;
  /** The result in a word, as each game puts it. */
  readonly outcome: string;
  /** Each seat that played, for whoever held it when bets locked. */
  readonly seats: ReadonlyArray<{
    readonly seat: Seat;
    /** Everything the seat bet in the round. */
    readonly wageredCents: number;
    readonly netCents: number;
  }>;
  /** The game's own row for each hand, plain JSON, or none in a game without hands. */
  readonly hands: ReadonlyArray<HandRow>;
  /** The shoe as bets locked, with its Hi-Lo count, or null when it isn't known or the game has none. */
  readonly shoe: {
    readonly cardsLeft: number;
    readonly hiLoCount: number;
  } | null;
};

/** `seq` is the latest view's when the player chose, so a message that arrives late can be told from a new one. */
export type GameClientMessage<Seat extends number, Action extends GameAction> =
  | { readonly type: "sit"; readonly seat: Seat; readonly seq: number }
  | {
      readonly type: "act";
      readonly seat: Seat;
      readonly seq: number;
      readonly action: Action;
    };

/**
 * Why a host refuses a client itself, whatever the game. `tableBusy` is for a
 * request the table can't take yet, when trying again can work: another
 * player's sit is still taking its money, the player's own payout hasn't
 * reached their wallet, or something failed on the host's side.
 * `handUnsettled` is for a player whose last hand is still in the round they
 * left. `tooLate` is for what a player sent before the decision it would now
 * answer came up, or before they last sat down or left.
 */
export type HostRefusal =
  "tableBusy" | "handUnsettled" | "seatTaken" | "notSeated" | "tooLate";

/** How a host closes a socket whose client shouldn't come back by itself, since it would only be closed again. */
export type HostCloseCodes = {
  /** The table has all the viewers it takes. */
  readonly tableFull: 4001;
  /** The player opened another socket, and this was their oldest. */
  readonly socketReplaced: 4002;
};

/** What a player has away from every table, which table has the rest, and what they owe in markers. */
export type PlayerWallet = {
  readonly balanceCents: number;
  readonly debtCents: number;
  /** Bankruptcy works once per UTC day. */
  readonly isBankruptToday: boolean;
  /** The table that has the player's money, or null when none does. A seat they're in comes before a hand they left. */
  readonly tableId: string | null;
};

/** What a player's rounds of one game have come to, all 0 before their first. It counts rounds and not hands, which not every game has. */
export type GameStats = {
  /** Once for a round, however many seats the player had in it. */
  readonly rounds: number;
  readonly wageredCents: number;
  readonly netCents: number;
  /** Seats that came out of a round ahead, behind and even. */
  readonly wins: number;
  readonly losses: number;
  readonly pushes: number;
  /** The most a seat has won in one round, or 0. */
  readonly biggestWinCents: number;
};

/** The wallet as a table reports it, with what the player is worth and how they've done at the table's game. */
export type ReportedWallet = PlayerWallet & {
  /** The balance minus the debt, with the chips at a table counted in, as of the last round the host has recorded. */
  readonly netWorthCents: number;
  readonly peakNetWorthCents: number;
  readonly gameStats: GameStats;
};

/**
 * What a host tells a client beside the game itself. `tableFull` comes before
 * the close with that code, since a close event can take ten seconds to arrive
 * at a client that hasn't sent anything. `wallet` is the player's own, and never
 * comes while money of theirs is on its way to or from it. `names` lists the
 * taken seats and who's in each, and goes to every viewer, spectators included.
 * `rounds` is how many of this table's game the player has played, as of when
 * the list was sent. A guest has none in it, and nor does a player before their
 * first.
 * It comes from the host because the game knows seats and not people.
 */
export type HostNotice =
  | { readonly kind: "tableFull" }
  | { readonly kind: "wallet"; readonly wallet: ReportedWallet }
  | {
      readonly kind: "names";
      readonly names: ReadonlyArray<{
        readonly seat: number;
        readonly name: string;
        readonly rounds?: number;
      }>;
    };

/** A message with the host's clock as it was sent, which is the clock its times are by. */
export type Stamped<Message> = Message & { readonly sentAt: number };

/** What a host sends: a snapshot first, then an update for each change, or why it refused what the client asked for. */
export type GameServerMessage<View, ClientEvent, Reason extends string> =
  | { readonly kind: "snapshot"; readonly view: View }
  | {
      readonly kind: "update";
      readonly view: View;
      readonly events: ReadonlyArray<ClientEvent>;
    }
  | { readonly kind: "rejected"; readonly reason: Reason };

/**
 * What a table game gives the host that runs it. `View` and `ClientEvent` are
 * types of their own so a host can't send a state or an event it hasn't
 * redacted, and `Reason` is one so it can't refuse for a reason the client
 * doesn't know.
 */
export type TableGame<
  State extends GameState<Seat>,
  Seat extends number,
  Action extends GameAction,
  Event extends GameEvent,
  View,
  ClientEvent,
  Reason extends string,
  Stored,
> = {
  /** A new table, ready for players to join. */
  readonly openTable: (
    rules: State["rules"],
    now: number,
    randomInt: RandomInt,
  ) => State;
  /** A stored table with the time limits these rules give it, and their value for any rule it was stored without. Nothing else changes. */
  readonly withTimeLimits: (stored: Stored, rules: State["rules"]) => State;
  /** A stale timer returns the same state object, and any other intent it applies a new one. */
  readonly applyIntent: (
    state: State,
    intent: GameIntent<Seat, Action>,
    now: number,
    randomInt: RandomInt,
  ) => GameResult<State, Event, Reason>;
  /**
   * Whether the decision this action would answer came up after the view with
   * this seq. A view that already has the event that opened it is in time.
   * The host itself checks for a player who has sat down or left since.
   */
  readonly isLate: (state: State, action: Action, seq: number) => boolean;
  /** Why a player can't sit down, or null when only `join` is left to refuse the seat. */
  readonly sitRejection: (
    rules: State["rules"],
    heldSeats: ReadonlyArray<Seat>,
    walletCents: number,
  ) => Reason | null;
  /** Whether the player in a seat is broke there, so the host may lend to them. */
  readonly canTakeMarker: (state: State, seat: Seat) => boolean;
  /** What the holder of these seats sees, or a spectator with none. */
  readonly viewFor: (state: State, seats: ReadonlyArray<Seat>) => View;
  readonly redactEvent: (event: Event) => ClientEvent;
  readonly walletChange: (event: Event) => WalletChange<Seat> | null;
  /** The round an event ended, or null for any other event. */
  readonly roundResult: (event: Event) => RoundResult<Seat> | null;
  readonly clientMessageSchema: ZodType<GameClientMessage<Seat, Action>>;
};
