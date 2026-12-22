import { z } from "zod";

import { playerActionSchema } from "./intents.ts";
import type { RejectReason } from "./intents.ts";
import { SEAT_NUMBERS } from "./rules.ts";
import type { ClientEvent, TableView } from "./view.ts";

/** What a client may send. The host still checks that the seat is the client's. */
export const clientMessageSchema = z
  .object({
    type: z.literal("act"),
    seat: z.literal(SEAT_NUMBERS),
    action: playerActionSchema,
  })
  .strict();

export type ClientMessage = Readonly<z.infer<typeof clientMessageSchema>>;

/** What a host sends: a snapshot first, then an update for each change, or why it refused the client's action. */
export type ServerMessage =
  | { readonly kind: "snapshot"; readonly view: TableView }
  | {
      readonly kind: "update";
      readonly view: TableView;
      readonly events: ReadonlyArray<ClientEvent>;
    }
  | { readonly kind: "rejected"; readonly reason: RejectReason };
