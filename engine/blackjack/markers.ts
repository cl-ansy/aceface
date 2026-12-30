import { isBroke } from "../markers.ts";
import type { SeatNumber, TableRules } from "./rules.ts";

/** What a marker needs to know of a table's view, whoever it's for. */
type MarkerView = {
  readonly rules: Pick<TableRules, "minBetCents">;
  readonly round: unknown;
  readonly seats: Readonly<
    Partial<
      Record<
        SeatNumber,
        { readonly balanceCents: number; readonly betCents: number | null }
      >
    >
  >;
};

/**
 * A seat can take a marker only while broke: between rounds, with no bet in
 * and less than the table's minimum bet. Lending to a player with money left
 * would let them bet bigger on credit.
 */
export function canTakeMarker(view: MarkerView, seat: SeatNumber): boolean {
  const seatState = view.seats[seat];
  return (
    view.round === null &&
    seatState !== undefined &&
    seatState.betCents === null &&
    isBroke(seatState.balanceCents, view.rules)
  );
}
