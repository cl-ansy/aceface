import type { SeatNumber, TableRules } from "./rules.ts";

/** What one marker lends: 1,000 credits. */
export const MARKER_CENTS = 100_000;

/** What a marker needs to know of a table: the host's state and a client's view both fit. */
export type MarkerTable = {
  readonly rules: Pick<TableRules, "minBetCents">;
  readonly round: object | null;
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
export function canTakeMarker(table: MarkerTable, seat: SeatNumber): boolean {
  const seatState = table.seats[seat];
  return (
    table.round === null &&
    seatState !== undefined &&
    seatState.betCents === null &&
    seatState.balanceCents < table.rules.minBetCents
  );
}
