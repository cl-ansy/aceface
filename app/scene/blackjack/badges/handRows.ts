import type {
  SeatNumber,
  HandResult,
  HandStatus,
  PublicView,
  ClientCard,
} from "@aceface/engine/blackjack";

export type HandRow = {
  /** The hand's id, the same in the round and its summary. */
  readonly key: number;
  readonly seat: SeatNumber;
  readonly cards: ReadonlyArray<ClientCard>;
  readonly isNatural: boolean;
  /** The hand being played now. */
  readonly isActing: boolean;
  /** Null once the round is over, when the result says what it came to. */
  readonly betCents: number | null;
  /** Known once the hand settles, or as soon as it busts or surrenders, which settle nothing the dealer can change. */
  readonly result: HandResult | null;
  readonly netCents: number | null;
  /** The seat's player left mid-round, so the hand isn't a new player's. */
  readonly departed: boolean;
  /** One of the hands its seat split into. */
  readonly isSplit: boolean;
};

function isSplitSeat(
  hands: ReadonlyArray<{ readonly seat: SeatNumber }>,
  seat: SeatNumber,
): boolean {
  return hands.filter((hand) => hand.seat === seat).length > 1;
}

function decidedResult(status: HandStatus): HandResult | null {
  switch (status) {
    case "busted":
      return "bust";
    case "surrendered":
      return "surrender";
    default:
      return null;
  }
}

/** Every hand on the table this round, or the last round's until it's cleared. */
export function handRows(view: PublicView): ReadonlyArray<HandRow> {
  if (view.round) {
    const { departedSeats, hands } = view.round;
    return hands.map((hand) => ({
      key: hand.id,
      seat: hand.seat,
      cards: hand.cards,
      isNatural: hand.status === "natural" || hand.status === "evenMoney",
      isActing: hand.status === "acting",
      betCents: hand.betCents,
      result: hand.settlement?.result ?? decidedResult(hand.status),
      netCents: hand.settlement?.netCents ?? null,
      departed: departedSeats.includes(hand.seat),
      isSplit: isSplitSeat(hands, hand.seat),
    }));
  }
  if (!view.lastRound) {
    return [];
  }
  const { departedSeats, hands } = view.lastRound;
  return hands.map((hand) => ({
    key: hand.hand,
    seat: hand.seat,
    cards: hand.cards,
    isNatural: hand.natural,
    isActing: false,
    betCents: null,
    result: hand.result,
    netCents: hand.netCents,
    departed: departedSeats.includes(hand.seat),
    isSplit: isSplitSeat(hands, hand.seat),
  }));
}
