import { z } from "zod";

import type { GameServerMessage, HostRefusal } from "../tableGame.ts";
import type { HostRejectReason } from "./host.ts";
import { playerActionSchema } from "./intents.ts";
import type { RejectReason } from "./intents.ts";
import { SEAT_NUMBERS } from "./rules.ts";
import type { ClientEvent, TableView } from "./view.ts";

/** The seq of the client's latest view. The host refuses one the table hasn't reached. */
const seqSchema = z.number().int().nonnegative();

/** What a client may send. The host still checks that the seat is the client's. */
export const clientMessageSchema = z.discriminatedUnion("type", [
  /** Sitting moves the player's whole wallet to the seat, so there's no amount to send. */
  z
    .object({
      type: z.literal("sit"),
      seat: z.literal(SEAT_NUMBERS),
      seq: seqSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("act"),
      seat: z.literal(SEAT_NUMBERS),
      seq: seqSchema,
      action: playerActionSchema,
    })
    .strict(),
]);

export type ClientMessage = Readonly<z.infer<typeof clientMessageSchema>>;

export type ServerRejectReason = RejectReason | HostRejectReason | HostRefusal;

export type ServerMessage = GameServerMessage<
  TableView,
  ClientEvent,
  ServerRejectReason
>;
