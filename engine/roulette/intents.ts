import { z } from "zod";

import type { GameIntent } from "../tableGame.ts";
import type { SeatNumber } from "./rules.ts";
import { isSpotId } from "./spots.ts";

export const betsSchema = z.record(
  z.string().refine(isSpotId, { message: "Not a spot" }),
  z.number().int(),
);

/** What a seated player sends. The host adds the seat. */
export const playerActionSchema = z.discriminatedUnion("type", [
  /** The seat's whole layout, which replaces everything it had down. */
  z.object({ type: z.literal("setBets"), bets: betsSchema }).strict(),
  z.object({ type: z.literal("ready") }).strict(),
  z.object({ type: z.literal("leave") }).strict(),
]);

export type PlayerAction = Readonly<z.infer<typeof playerActionSchema>>;

export type PlayerActionType = PlayerAction["type"];

export type TableIntent = GameIntent<SeatNumber, PlayerAction>;

export const REJECT_REASONS = [
  "notSeated",
  "notAllowed",
  "seatTaken",
  "betOutOfRange",
  "insufficientBalance",
] as const;

export type RejectReason = (typeof REJECT_REASONS)[number];
