import type { TableEvent } from "./events.ts";
import type { TableIntent } from "./intents.ts";
import { isBroke } from "./markers.ts";
import { reduce } from "./reducer.ts";
import type { ReduceResult } from "./reducer.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import type { Hand, TableState } from "./state.ts";

/** The seats one player can hold at a table. The only limit on it: the view and the messages take any number. */
export const MAX_SEATS_PER_PLAYER = 1;

/** Why a host refuses a player before asking the reducer, which doesn't know who holds a seat or what's in a wallet. */
export type HostRejectReason = "seatLimit" | "balanceTooLow";

export type Shuffle = (cards: Hand) => Hand;

type Settled = {
  readonly state: TableState;
  readonly events: ReadonlyArray<TableEvent>;
};

/** Answers every shuffle the table is waiting on, as a new table is before anyone can join. */
export function answerShuffles(
  start: TableState,
  now: number,
  shuffle: Shuffle,
): Settled {
  let state = start;
  const events: Array<TableEvent> = [];
  while (state.pendingShuffle !== null) {
    const result = reduce(
      state,
      { type: "shuffle", order: shuffle(state.pendingShuffle) },
      now,
    );
    if (result.kind === "rejected") {
      throw new Error(`The host's shuffle was refused: ${result.reason}`);
    }
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

/**
 * Runs an intent and answers the shuffles it leads to, so the state it returns is never waiting on the host.
 * A stale timer returns the same state object: compare that, not the events, since an insurance answer can emit none.
 */
export function applyIntent(
  state: TableState,
  intent: TableIntent,
  now: number,
  shuffle: Shuffle,
): ReduceResult {
  const result = reduce(state, intent, now);
  if (result.kind === "rejected") {
    return result;
  }
  const settled = answerShuffles(result.state, now, shuffle);
  return {
    kind: "applied",
    state: settled.state,
    events: [...result.events, ...settled.events],
  };
}

/** Why a player can't sit down, or null when only the reducer's `join` is left to refuse the seat. */
export function sitRejection(
  rules: TableRules,
  heldSeats: ReadonlyArray<SeatNumber>,
  walletCents: number,
): HostRejectReason | null {
  if (heldSeats.length >= MAX_SEATS_PER_PLAYER) {
    return "seatLimit";
  }
  return isBroke(walletCents, rules) ? "balanceTooLow" : null;
}

/**
 * What an event moves into a player's wallet: their seat's balance once
 * they're out of it, then whatever settles after a mid-round leave. Negative
 * when they sit down.
 *
 * A settlement with a null balance belongs to whoever held the seat at
 * `betsLocked`, not to whoever holds it now, since someone else can sit
 * there before the round ends.
 */
export function walletChangeCents(event: TableEvent): number {
  switch (event.type) {
    case "seatJoined":
      return -event.balanceCents;
    case "seatLeft":
    case "seatReleased":
      return event.balanceCents;
    case "handSettled":
    case "insuranceSettled":
      return event.balanceCents === null ? event.creditCents : 0;
    default:
      return 0;
  }
}
