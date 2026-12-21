import type { SeatNumber } from "./rules.ts";
import type { Hand } from "./state.ts";

/** What a seated player sends. The host adds the seat. */
export type PlayerAction =
  | { readonly type: "bet"; readonly amountCents: number }
  | { readonly type: "withdrawBet" }
  | { readonly type: "sitOut" }
  | { readonly type: "leave" }
  | { readonly type: "insurance"; readonly take: boolean }
  | { readonly type: "evenMoney"; readonly take: boolean }
  | { readonly type: "hit" }
  | { readonly type: "stand" }
  | { readonly type: "double" }
  | { readonly type: "split" }
  | { readonly type: "surrender" };

export type PlayerActionType = PlayerAction["type"];

export type SeatedAction = PlayerAction & { readonly seat: SeatNumber };

/** Intents only the host sends. A client never sets a balance or a seat. */
export type HostIntent =
  | {
      readonly type: "join";
      readonly seat: SeatNumber;
      readonly balanceCents: number;
    }
  | {
      readonly type: "credit";
      readonly seat: SeatNumber;
      readonly amountCents: number;
    }
  | { readonly type: "timerExpired"; readonly deadlineId: number }
  | { readonly type: "shuffle"; readonly order: Hand };

export type TableIntent = SeatedAction | HostIntent;

export const REJECT_REASONS = [
  "wrongPhase",
  "notSeated",
  "notYourTurn",
  "notAllowed",
  "betOutOfRange",
  "insufficientBalance",
  "seatTaken",
] as const;

export type RejectReason = (typeof REJECT_REASONS)[number];
