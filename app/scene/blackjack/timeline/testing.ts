import type { PlayerAction } from "@game/blackjack/intents";
import type { SeatNumber, TableRules } from "@game/blackjack/rules";
import type { Hand, TableState } from "@game/blackjack/state";
import { applied, seatedTable } from "@game/blackjack/testing/tables";
import { redactEvent, viewFor } from "@game/blackjack/view";

import type { TableMessage } from "@/connection/TableConnection";

/**
 * A reducer table that turns seated actions into the messages a connection
 * sends, viewed from the first seat. For tests.
 */
export function messageTable(
  seats: ReadonlyArray<SeatNumber>,
  shoeTop: Hand,
  table: { rules?: Partial<TableRules>; balanceCents?: number } = {},
) {
  let state: TableState = seatedTable(seats, { ...table, shoeTop });
  const viewer = seats[0] ?? "spectator";
  return {
    snapshot(): TableMessage {
      return { kind: "snapshot", view: viewFor(state, viewer) };
    },
    act(action: PlayerAction, seat: SeatNumber = seats[0] ?? 1): TableMessage {
      const step = applied(state, { ...action, seat });
      state = step.state;
      return {
        kind: "update",
        view: viewFor(state, viewer),
        events: step.events.map(redactEvent),
      };
    },
    bet(seat: SeatNumber = seats[0] ?? 1): TableMessage {
      return this.act(
        { type: "bet", amountCents: state.rules.minBetCents },
        seat,
      );
    },
  };
}
