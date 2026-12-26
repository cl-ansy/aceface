import type { GameTypes, TableMessage } from "@/connection/TableConnection";
import type { AnyGame } from "@/state/games";

export function heldSeat<Seat extends number>(
  view: {
    readonly you: {
      readonly seats: ReadonlyArray<{ readonly seat: Seat }>;
    } | null;
  } | null,
): Seat | null {
  return view?.you?.seats[0]?.seat ?? null;
}

/** What a game answers when a player can leave a hand behind in the round. */
export type HandsLeft<Game extends GameTypes> = {
  /** Whether the player at this seat has a hand in the round. */
  hasHand(view: Game["view"], seat: Game["seat"]): boolean;
  /** Whether a hand you left at this seat is in the round a dropped link comes back to. */
  isStillOut(
    before: Game["view"],
    after: Game["view"],
    seat: Game["seat"],
  ): boolean;
  /** The seq at which an update ended the round, or null while it's still on. */
  roundEndSeq(
    view: Game["view"],
    events: ReadonlyArray<Game["event"]>,
  ): number | null;
};

/**
 * Which seat was yours as each event happened. The scene lands events after
 * the table sends them, and you can have left or sat down in between.
 */
export type SeatHistory<Game extends GameTypes> = {
  /**
   * Takes each view as it arrives, with the one before it, before the scene
   * plays it. Events up to `landedSeq` are over and won't be asked about.
   */
  follow(
    before: Game["view"] | null,
    message: TableMessage<Game>,
    landedSeq: number,
  ): void;
  /** Your seat as of this event: the one you left mid-round while its hands play on. */
  seatAt(seq: number): Game["seat"] | null;
  /** The seat you left mid-round, while the scene at this event still has that round to finish. */
  leftSeatAt(seq: number): Game["seat"] | null;
  /** The seat whose hands still play on at the table, whatever the scene shows. */
  seatStillOut(): Game["seat"] | null;
};

export function createSeatHistory(
  handsLeft?: HandsLeft<AnyGame>,
): SeatHistory<AnyGame> {
  let seat: AnyGame["seat"] | null = null;
  let updates: ReadonlyArray<{
    readonly lastSeq: number;
    readonly seat: AnyGame["seat"] | null;
  }> = [];
  let left: {
    readonly seat: AnyGame["seat"];
    /** The event that ended the round, null while it's still on at the table. */
    readonly endSeq: number | null;
  } | null = null;

  function seatStillOut(): AnyGame["seat"] | null {
    return left !== null && left.endSeq === null ? left.seat : null;
  }

  return {
    follow(before, message, landedSeq) {
      const { view } = message;
      const seatBefore = heldSeat(before);
      const seatAfter = heldSeat(view);
      seat = seatAfter;
      if (
        before !== null &&
        seatBefore !== null &&
        seatBefore !== seatAfter &&
        handsLeft?.hasHand(before, seatBefore)
      ) {
        left = { seat: seatBefore, endSeq: null };
      }
      if (message.kind === "snapshot") {
        updates = [];
        const leftSeat =
          seatStillOut() ?? (seatBefore === seatAfter ? null : seatBefore);
        left =
          before !== null &&
          leftSeat !== null &&
          handsLeft?.isStillOut(before, view, leftSeat)
            ? { seat: leftSeat, endSeq: null }
            : null;
        return;
      }
      const outSeat = seatStillOut();
      updates = [
        ...updates.filter(({ lastSeq }) => lastSeq > landedSeq),
        { lastSeq: view.seq, seat: outSeat ?? seatAfter ?? seatBefore },
      ];
      if (outSeat !== null) {
        left = {
          seat: outSeat,
          endSeq: handsLeft?.roundEndSeq(view, message.events) ?? null,
        };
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
