import type { TableView as BlackjackView } from "@aceface/engine/blackjack";
import { SEAT_NUMBERS as BLACKJACK_SEATS } from "@aceface/engine/blackjack";
import type { TableView as RouletteView } from "@aceface/engine/roulette";
import { SEAT_NUMBERS as ROULETTE_SEATS } from "@aceface/engine/roulette";

/**
 * What a lobby shows of a table. Each is made from the view someone with no seat
 * gets, never from the state, and has no card, number or result, which a page
 * at the table holds back until it has landed.
 */
export type TableSummary = {
  readonly phase: string;
  /** Each taken seat, with what it has bet on this round. */
  readonly taken: ReadonlyArray<{
    readonly seat: number;
    readonly betCents: number;
  }>;
};

export function blackjackSummary({
  phase,
  seats,
  round,
}: BlackjackView): TableSummary {
  return {
    phase,
    taken: BLACKJACK_SEATS.flatMap((seat) => {
      const seatView = seats[seat];
      if (seatView === undefined) {
        return [];
      }
      // The hands of a seat someone left are theirs, not its new player's.
      const hands =
        round === null || round.departedSeats.includes(seat)
          ? []
          : round.hands.filter((hand) => hand.seat === seat);
      return [
        {
          seat,
          betCents:
            seatView.betCents ??
            hands.reduce((sum, { betCents }) => sum + betCents, 0),
        },
      ];
    }),
  };
}

export function rouletteSummary({ phase, seats }: RouletteView): TableSummary {
  return {
    phase,
    taken: ROULETTE_SEATS.flatMap((seat) => {
      const seatView = seats[seat];
      return seatView === undefined
        ? []
        : [
            {
              seat,
              betCents: Object.values(seatView.bets).reduce(
                (sum, cents) => sum + cents,
                0,
              ),
            },
          ];
    }),
  };
}
