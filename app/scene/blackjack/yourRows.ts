import type { SeatNumber } from "@game/blackjack/rules";
import type { HandResult } from "@game/blackjack/state";
import type { PublicView } from "@game/blackjack/project";
import type { ClientCard } from "@game/blackjack/view";

export type HandRow = {
  readonly key: number;
  readonly cards: ReadonlyArray<ClientCard>;
  readonly isNatural: boolean;
  readonly betCents: number | null;
  readonly result: HandResult | null;
  readonly netCents: number | null;
};

/**
 * Your hands this round, or the last round's results until the next deal.
 * Hands at a seat its player left mid-round are theirs, not a new player's.
 */
export function yourRows(
  view: PublicView,
  seat: SeatNumber,
): ReadonlyArray<HandRow> {
  if (view.round) {
    if (view.round.departedSeats.includes(seat)) {
      return [];
    }
    return view.round.hands
      .filter((hand) => hand.seat === seat)
      .map((hand) => ({
        key: hand.id,
        cards: hand.cards,
        isNatural: hand.status === "natural" || hand.status === "evenMoney",
        betCents: hand.betCents,
        result: hand.settlement?.result ?? null,
        netCents: hand.settlement?.netCents ?? null,
      }));
  }
  if (!view.lastRound || view.lastRound.departedSeats.includes(seat)) {
    return [];
  }
  return view.lastRound.hands
    .filter((hand) => hand.seat === seat)
    .map((hand) => ({
      key: hand.hand,
      cards: hand.cards,
      isNatural: hand.natural,
      betCents: null,
      result: hand.result,
      netCents: hand.netCents,
    }));
}
