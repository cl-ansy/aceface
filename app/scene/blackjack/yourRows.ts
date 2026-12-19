import type { SeatNumber } from "@game/blackjack/rules";
import type { HandResult } from "@game/blackjack/state";
import type { ClientCard, TableView } from "@game/blackjack/view";

export type HandRow = {
  readonly key: number;
  readonly cards: ReadonlyArray<ClientCard>;
  readonly isNatural: boolean;
  readonly betCents: number | null;
  readonly result: HandResult | null;
  readonly netCents: number | null;
};

/** Your hands this round, or the last round's results until the next deal. */
export function yourRows(
  view: TableView,
  seat: SeatNumber,
): ReadonlyArray<HandRow> {
  if (view.round) {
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
  return (view.lastRound?.hands ?? [])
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
