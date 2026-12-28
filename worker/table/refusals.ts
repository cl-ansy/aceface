import type { HostRefusal } from "@aceface/engine";

import { isOwed, isSeatTaken, isSettling, seatsOf } from "./sittings.ts";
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
    sittings,
    pendingSit,
  }: Pick<TableRecord<unknown, number>, "sittings" | "pendingSit">,
  { userId, movedSeq }: Sender,
  { seat, seq }: SeatMessage,
): HostRefusal | null {
  if (seq < movedSeq) {
    return "tooLate";
  }
  if (isSettling(sittings, userId)) {
    return "handUnsettled";
  }
  if (isSeatTaken(sittings, seat)) {
    return "seatTaken";
  }
  return pendingSit === null && !isOwed(sittings, userId) ? null : "tableBusy";
}

/** Why the table itself won't pass the player's action on to the game. */
export function actionRefusal(
  { sittings }: Pick<TableRecord<unknown, number>, "sittings">,
  { userId, movedSeq }: Sender,
  { seat, seq }: SeatMessage,
  isLateInGame: boolean,
): HostRefusal | null {
  if (!seatsOf(sittings, userId).includes(seat)) {
    return "notSeated";
  }
  return seq < movedSeq || isLateInGame ? "tooLate" : null;
}
