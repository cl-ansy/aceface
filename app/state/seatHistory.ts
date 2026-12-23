import type { SeatNumber, TableView } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";

export function heldSeat(view: TableView | null): SeatNumber | null {
  return view?.you?.seats[0]?.seat ?? null;
}

/** Whether the player at this seat has a hand in the round. A departed seat's hands belong to the player who left it. */
function hasHand({ round }: TableView, seat: SeatNumber): boolean {
  return (
    round !== null &&
    !round.departedSeats.includes(seat) &&
    round.hands.some((hand) => hand.seat === seat)
  );
}

/**
 * Whether it's the round it was before a dropped link. Views carry no round
 * id and hand ids start again each round, so the cards tell them apart: each
 * hand keeps its first one, even split.
 */
function isSameRound(
  before: NonNullable<TableView["round"]>,
  after: NonNullable<TableView["round"]>,
): boolean {
  return (
    before.dealer[0] === after.dealer[0] &&
    before.hands.every(({ id, seat, cards }) =>
      after.hands.some(
        (hand) =>
          hand.id === id && hand.seat === seat && hand.cards[0] === cards[0],
      ),
    )
  );
}

/** Whether a hand you left at this seat is in the round a dropped link comes back to. */
function isStillOut(
  before: TableView,
  after: TableView,
  seat: SeatNumber,
): boolean {
  if (after.round === null || !after.round.departedSeats.includes(seat)) {
    return false;
  }
  return before.round === null
    ? (before.seats[seat]?.betCents ?? null) !== null
    : isSameRound(before.round, after.round);
}

/**
 * Which seat was yours as each event happened. The scene lands events after
 * the table sends them, and you can have left or sat down in between.
 */
export type SeatHistory = {
  /**
   * Takes each view as it arrives, with the one before it, before the scene
   * plays it. Events up to `landedSeq` are over and won't be asked about.
   */
  follow(
    before: TableView | null,
    message: TableMessage,
    landedSeq: number,
  ): void;
  /** Your seat as of this event: the one you left mid-round while its hands play on. */
  seatAt(seq: number): SeatNumber | null;
  /** The seat you left mid-round, or before the scene had shown the round's end, while the scene at this event still has that round to finish. */
  leftSeatAt(seq: number): SeatNumber | null;
  /** The seat whose hands still play on at the table, whatever the scene shows. */
  seatStillOut(): SeatNumber | null;
};

export function createSeatHistory(): SeatHistory {
  let seat: SeatNumber | null = null;
  let updates: ReadonlyArray<{
    readonly lastSeq: number;
    readonly seat: SeatNumber | null;
  }> = [];
  let left: {
    readonly seat: SeatNumber;
    /** The event that ended the round, null while it's still on at the table. */
    readonly endSeq: number | null;
  } | null = null;
  /** Your seat in the last round to end at the table, and the event that ended it. */
  let ended: { readonly seat: SeatNumber; readonly endSeq: number } | null =
    null;

  function seatStillOut(): SeatNumber | null {
    return left !== null && left.endSeq === null ? left.seat : null;
  }

  return {
    follow(before, message, landedSeq) {
      const { view } = message;
      const seatBefore = heldSeat(before);
      const seatAfter = heldSeat(view);
      seat = seatAfter;
      if (before !== null && seatBefore !== null && seatBefore !== seatAfter) {
        if (hasHand(before, seatBefore)) {
          left = { seat: seatBefore, endSeq: null };
        } else if (ended?.seat === seatBefore && landedSeq < ended.endSeq) {
          left = ended;
        }
      }
      if (message.kind === "snapshot") {
        updates = [];
        ended = null;
        const leftSeat =
          seatStillOut() ?? (seatBefore === seatAfter ? null : seatBefore);
        left =
          before !== null &&
          leftSeat !== null &&
          isStillOut(before, view, leftSeat)
            ? { seat: leftSeat, endSeq: null }
            : null;
        return;
      }
      const roundEnd = message.events.find(
        (event) => event.type === "roundEnded",
      );
      if (
        roundEnd !== undefined &&
        before !== null &&
        seatBefore !== null &&
        hasHand(before, seatBefore)
      ) {
        ended = { seat: seatBefore, endSeq: roundEnd.seq };
      }
      const outSeat = seatStillOut();
      updates = [
        ...updates.filter(({ lastSeq }) => lastSeq > landedSeq),
        { lastSeq: view.seq, seat: outSeat ?? seatAfter ?? seatBefore },
      ];
      if (outSeat !== null) {
        const viewEnd = view.round === null ? view.seq : null;
        left = { seat: outSeat, endSeq: roundEnd?.seq ?? viewEnd };
      }
    },
    seatAt(seq) {
      const update = updates.find(({ lastSeq }) => lastSeq >= seq);
      return update === undefined ? seat : update.seat;
    },
    leftSeatAt(seq) {
      return left !== null && (left.endSeq === null || seq < left.endSeq)
        ? left.seat
        : null;
    },
    seatStillOut,
  };
}
