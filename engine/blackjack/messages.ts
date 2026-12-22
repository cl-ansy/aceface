import { z } from "zod";

import type { HostRejectReason } from "./host.ts";
import { playerActionSchema } from "./intents.ts";
import type { RejectReason } from "./intents.ts";
import { SEAT_NUMBERS } from "./rules.ts";
import type { ClientEvent, TableView } from "./view.ts";

/** What a client may send. The host still checks that the seat is the client's. */
export const clientMessageSchema = z.discriminatedUnion("type", [
  /** Sitting moves the player's whole wallet to the seat, so there's no amount to send. */
  z.object({ type: z.literal("sit"), seat: z.literal(SEAT_NUMBERS) }).strict(),
  z
    .object({
      type: z.literal("act"),
      seat: z.literal(SEAT_NUMBERS),
      action: playerActionSchema,
    })
    .strict(),
]);

export type ClientMessage = Readonly<z.infer<typeof clientMessageSchema>>;

export type ServerRejectReason = RejectReason | HostRejectReason;

/** What a host sends: a snapshot first, then an update for each change, or why it refused what the client asked for. */
export type ServerMessage =
  | { readonly kind: "snapshot"; readonly view: TableView }
  | {
      readonly kind: "update";
      readonly view: TableView;
      readonly events: ReadonlyArray<ClientEvent>;
    }
  | { readonly kind: "rejected"; readonly reason: ServerRejectReason };
