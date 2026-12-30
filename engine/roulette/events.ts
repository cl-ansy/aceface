import type { SeatNumber } from "./rules.ts";
import type { Bets, RoundSummary } from "./state.ts";
import type { Pocket } from "./wheel.ts";

/** Money events carry the seat's balance after the event. */
export type TableEventBody =
  | { type: "seatJoined"; seat: SeatNumber; balanceCents: number }
  | { type: "seatLeft"; seat: SeatNumber; balanceCents: number }
  | { type: "seatReleased"; seat: SeatNumber; balanceCents: number }
  | {
      type: "seatCredited";
      seat: SeatNumber;
      amountCents: number;
      balanceCents: number;
    }
  | {
      type: "betsSet";
      seat: SeatNumber;
      /** The seat's whole layout. */
      bets: Bets;
      balanceCents: number;
      /** Set when these bets opened the betting window. */
      deadlineAt: number | null;
    }
  | { type: "seatReady"; seat: SeatNumber }
  | { type: "betsLocked" }
  | { type: "numberDrawn"; pocket: Pocket }
  | {
      type: "betsSettled";
      seat: SeatNumber;
      netCents: number;
      /** What the winning bets give back, stakes included. */
      creditCents: number;
      balanceCents: number;
    }
  | {
      type: "roundEnded";
      summary: RoundSummary;
      /** By the host's clock. */
      ballLandsAt: number;
    };

export type TableEvent = Readonly<TableEventBody & { seq: number }>;

export type TableEventType = TableEventBody["type"];

export const EVENT_TYPES = [
  "seatJoined",
  "seatLeft",
  "seatReleased",
  "seatCredited",
  "betsSet",
  "seatReady",
  "betsLocked",
  "numberDrawn",
  "betsSettled",
  "roundEnded",
] as const satisfies ReadonlyArray<TableEventType>;

// Fails the typecheck, naming it, when the list above misses one.
type _Unlisted<
  Missing extends never = Exclude<TableEventType, (typeof EVENT_TYPES)[number]>,
> = Missing;
