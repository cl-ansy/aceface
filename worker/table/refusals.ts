import type { GameAction, GameState, HostRefusal } from "@aceface/engine";

import { isOwed, isSeatTaken, isSettling, seatsOf } from "./tableSessions.ts";
import type { TableRecord } from "./tableStorage.ts";

type Sender = {
  readonly userId: string;
  /** The table's seq when the player last sat down or left with this socket open, or 0. */
  readonly movedSeq: number;
};

type SeatMessage = {
  readonly seat: number;
  /** The seq of the view the player sent it from. */
  readonly seq: number;
};

/** Why the table itself won't let the player sit, whatever the game and their wallet say. */
export function sitRefusal(
  {
    tableSessions,
    pendingSit,
  }: Pick<TableRecord<unknown, number>, "tableSessions" | "pendingSit">,
  { userId, movedSeq }: Sender,
  { seat, seq }: SeatMessage,
): HostRefusal | null {
  if (seq < movedSeq) {
    return "tooLate";
  }
  if (isSettling(tableSessions, userId)) {
    return "handUnsettled";
  }
  if (isSeatTaken(tableSessions, seat)) {
    return "seatTaken";
  }
  return pendingSit === null && !isOwed(tableSessions, userId)
    ? null
    : "tableBusy";
}

/** Why the table itself won't pass the player's action on to the game. */
export function actionRefusal(
  { tableSessions }: Pick<TableRecord<unknown, number>, "tableSessions">,
  { userId, movedSeq }: Sender,
  { seat, seq }: SeatMessage,
  isLateInGame: boolean,
): HostRefusal | null {
  if (!seatsOf(tableSessions, userId).includes(seat)) {
    return "notSeated";
  }
  return seq < movedSeq || isLateInGame ? "tooLate" : null;
}

/** Whether a table that isn't open holds the action back. A round in play goes on, and a player can always leave. */
export function isHeldBack(
  {
    standing,
    state,
  }: Pick<TableRecord<GameState<number>, number>, "standing" | "state">,
  { type }: GameAction,
): boolean {
  return standing !== "open" && state.round === null && type !== "leave";
}
