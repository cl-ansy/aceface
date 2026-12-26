import { isBroke } from "../markers.ts";
import type { None, StaleField } from "../storedField.ts";
import type { RoundResult, WalletChange } from "../tableGame.ts";
import type { TableEvent } from "./events.ts";
import type { PlayerAction } from "./intents.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { hasBets, stakeCents } from "./state.ts";
import type { TableState } from "./state.ts";
import type { StoredTable } from "./storedTable.ts";

const MAX_SEATS_PER_PLAYER = 1;

/** Why a host refuses a player before asking the reducer, which doesn't know who holds a seat or what's in a wallet. */
export type HostRejectReason = "seatLimit" | "balanceTooLow";

/**
 * Fails the typecheck with the path of any stored field the engine no longer
 * has. `withTimeLimits` can't: a spread carries an old name along unnoticed.
 */
export type StaleStoredField = None<StaleField<StoredTable, TableState>>;

/**
 * A stored table with its config's betting window, and the config's value for
 * any rule it was stored without. A deadline already set stays as it is. A
 * table stored before `pastPockets` starts from its last round's.
 */
export function withTimeLimits(
  stored: StoredTable,
  rules: TableRules,
): TableState {
  return {
    ...stored,
    rules: {
      ...rules,
      ...stored.rules,
      bettingWindowMs: rules.bettingWindowMs,
    },
    pastPockets:
      stored.pastPockets ??
      (stored.lastRound === null ? [] : [stored.lastRound.pocket]),
  };
}

/** Whether an action was meant for a window that has closed since, going by the seq of the view it was sent from. */
export function isLate(
  { bettingSeq }: TableState,
  { type }: PlayerAction,
  seq: number,
): boolean {
  switch (type) {
    case "setBets":
    case "ready":
      return seq < bettingSeq;
    case "leave":
      return false;
  }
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

/** A seat can take a marker only with nothing down and too little to bet. */
export function canTakeMarker(
  { rules, seats }: TableState,
  seat: SeatNumber,
): boolean {
  const seatState = seats[seat];
  return (
    seatState !== undefined &&
    !hasBets(seatState.bets) &&
    isBroke(seatState.balanceCents, rules)
  );
}

/** What an event moves between a seat and a wallet. Nobody can leave between the lock and the payout, so there's never a `settlement`. */
export function walletChange(
  event: TableEvent,
): WalletChange<SeatNumber> | null {
  switch (event.type) {
    case "seatJoined":
      return { kind: "buyIn", seat: event.seat, cents: -event.balanceCents };
    case "seatLeft":
    case "seatReleased":
      return { kind: "cashOut", seat: event.seat, cents: event.balanceCents };
    case "seatCredited":
    case "betsSet":
    case "seatReady":
    case "betsLocked":
    case "numberDrawn":
    case "betsSettled":
    case "roundEnded":
      return null;
  }
}

/** The round an event ended, with what each seat bet and what that came to. */
export function roundResult(event: TableEvent): RoundResult<SeatNumber> | null {
  if (event.type !== "roundEnded") {
    return null;
  }
  const { summary } = event;
  return {
    summary,
    outcome: summary.pocket,
    seats: summary.seats.map(({ seat, bets, netCents }) => ({
      seat,
      wageredCents: stakeCents(bets),
      netCents,
    })),
    hands: [],
    shoe: null,
  };
}
