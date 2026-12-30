import type { CardName } from "../cards.ts";
import type { SeatNumber } from "./rules.ts";
import type {
  HandRef,
  HandResult,
  RoundRecord,
  RoundSummary,
} from "./state.ts";

export type CardTarget = HandRef | "dealer";

/**
 * Money events carry the seat's balance after the event. For a seat whose
 * player has left, `balanceCents` is null and `creditCents` goes to their wallet.
 */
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
      type: "betPlaced";
      seat: SeatNumber;
      amountCents: number;
      balanceCents: number;
      /** Set when this bet opened the betting window. */
      deadlineAt: number | null;
    }
  | { type: "betWithdrawn"; seat: SeatNumber; balanceCents: number }
  | { type: "satOut"; seat: SeatNumber; balanceCents: number }
  | { type: "betsLocked" }
  | { type: "cardDealt"; to: CardTarget; card: CardName; faceDown: boolean }
  | { type: "holeCardRevealed"; card: CardName }
  | {
      type: "insuranceOffered";
      offers: ReadonlyArray<{
        seat: SeatNumber;
        kind: "insurance" | "evenMoney";
      }>;
      /** The round's `opensAt`. */
      opensAt: number;
      deadlineAt: number | null;
    }
  | {
      type: "insuranceClosed";
      taken: ReadonlyArray<{
        seat: SeatNumber;
        amountCents: number;
        balanceCents: number | null;
      }>;
    }
  | { type: "dealerPeeked"; blackjack: boolean }
  | {
      type: "turnStarted";
      seat: SeatNumber;
      hand: number;
      /** The round's `opensAt`, past for every turn that comes after the deal has landed. */
      opensAt: number;
      deadlineAt: number;
    }
  | {
      type: "handSplit";
      seat: SeatNumber;
      hand: number;
      newHand: number;
      betCents: number;
      balanceCents: number;
    }
  | {
      type: "handDoubled";
      seat: SeatNumber;
      hand: number;
      betCents: number;
      balanceCents: number;
    }
  | { type: "handSurrendered"; seat: SeatNumber; hand: number }
  | { type: "handStood"; seat: SeatNumber; hand: number }
  | { type: "handBusted"; seat: SeatNumber; hand: number }
  | {
      type: "handSettled";
      seat: SeatNumber;
      hand: number;
      result: HandResult;
      netCents: number;
      /** Stake plus winnings. */
      creditCents: number;
      balanceCents: number | null;
    }
  | {
      type: "insuranceSettled";
      seat: SeatNumber;
      netCents: number;
      creditCents: number;
      balanceCents: number | null;
    }
  | {
      type: "roundEnded";
      summary: RoundSummary;
      /** By the host's clock. */
      endedAt: number;
      /** For the host only. Null for a round stored before this was kept. */
      record: RoundRecord | null;
    }
  | { type: "cutCardReached" }
  | { type: "shuffleNeeded" }
  | { type: "shoeShuffled"; cardCount: number };

export type TableEvent = Readonly<TableEventBody & { seq: number }>;

export type TableEventType = TableEventBody["type"];

export const EVENT_TYPES = [
  "seatJoined",
  "seatLeft",
  "seatReleased",
  "seatCredited",
  "betPlaced",
  "betWithdrawn",
  "satOut",
  "betsLocked",
  "cardDealt",
  "holeCardRevealed",
  "insuranceOffered",
  "insuranceClosed",
  "dealerPeeked",
  "turnStarted",
  "handSplit",
  "handDoubled",
  "handSurrendered",
  "handStood",
  "handBusted",
  "handSettled",
  "insuranceSettled",
  "roundEnded",
  "cutCardReached",
  "shuffleNeeded",
  "shoeShuffled",
] as const satisfies ReadonlyArray<TableEventType>;

// Fails the typecheck, naming it, when the list above misses one.
type _Unlisted<
  Missing extends never = Exclude<TableEventType, (typeof EVENT_TYPES)[number]>,
> = Missing;
