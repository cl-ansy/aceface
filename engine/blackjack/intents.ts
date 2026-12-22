import { z } from "zod";

import type { SeatNumber } from "./rules.ts";
import type { Hand } from "./state.ts";

/**
 * What a seated player sends. The host adds the seat. PlayerAction comes from
 * this schema, so an action the reducer knows is one a client can send.
 */
export const playerActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bet"), amountCents: z.number().int() }).strict(),
  z.object({ type: z.literal("withdrawBet") }).strict(),
  z.object({ type: z.literal("sitOut") }).strict(),
  z.object({ type: z.literal("leave") }).strict(),
  z.object({ type: z.literal("insurance"), take: z.boolean() }).strict(),
  z.object({ type: z.literal("evenMoney"), take: z.boolean() }).strict(),
  z.object({ type: z.literal("hit") }).strict(),
  z.object({ type: z.literal("stand") }).strict(),
  z.object({ type: z.literal("double") }).strict(),
  z.object({ type: z.literal("split") }).strict(),
  z.object({ type: z.literal("surrender") }).strict(),
]);

export type PlayerAction = Readonly<z.infer<typeof playerActionSchema>>;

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
