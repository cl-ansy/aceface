import type {
  PlayerAction,
  SeatNumber,
  TableRules,
  Hand,
  TableState,
  ClientEvent,
  PublicView,
} from "@aceface/engine/blackjack";
import {
  applyIntent,
  redactEvent,
  viewFor,
  applyClientEvent,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import type { TableMessage } from "@/connection/blackjack";
import { tableLayout } from "@/scene/blackjack/pieces/layout";
import type { PieceKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import { startingPurses } from "@/scene/blackjack/pieces/purse";
import { layoutAfter } from "@/scene/blackjack/timeline/purseSteps";

/**
 * A reducer table that turns seated actions into the messages a connection
 * sends, viewed from the first seat. It leaves the cards of a shuffle in the
 * order it gets them. For tests.
 */
export function messageTable(
  seats: ReadonlyArray<SeatNumber>,
  shoeTop: Hand,
  table: { rules?: Partial<TableRules>; balanceCents?: number } = {},
) {
  let state: TableState = seatedTable(seats, { ...table, shoeTop });
  const viewer = seats.slice(0, 1);
  return {
    snapshot(): TableMessage {
      return { kind: "snapshot", view: viewFor(state, viewer) };
    },
    act(action: PlayerAction, seat: SeatNumber = seats[0] ?? 1): TableMessage {
      const step = applyIntent(
        state,
        { ...action, seat },
        state.round?.opensAt ?? 0,
        (cards) => cards,
      );
      if (step.kind === "rejected") {
        throw new Error(`${action.type} refused: ${step.reason}`);
      }
      state = step.state;
      return {
        kind: "update",
        view: viewFor(state, viewer),
        events: step.events.map(redactEvent),
      };
    },
    /** The host's credit to a seat, as a marker or a buy-in. */
    credit(
      amountCents: number,
      seat: SeatNumber = seats[0] ?? 1,
    ): TableMessage {
      const step = applied(state, { type: "credit", seat, amountCents });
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

/**
 * Each event with the layouts on either side of it, as the timeline steps
 * them: purses start from `view`'s balances and follow the events after.
 * For tests.
 */
export function layoutSteps(
  view: PublicView,
  events: ReadonlyArray<ClientEvent>,
): ReadonlyArray<{
  readonly event: ClientEvent;
  readonly view: PublicView;
  readonly current: ReadonlyMap<PieceKey, PieceTarget>;
  readonly next: ReadonlyMap<PieceKey, PieceTarget>;
}> {
  let before = view;
  let purses = startingPurses(view);
  let current = tableLayout(view, purses);
  return events.map((event) => {
    const after = applyClientEvent(before, event);
    const step = layoutAfter(event, current, after, purses);
    const result = { event, view: after, current, next: step.layout };
    before = after;
    purses = step.purses;
    current = step.layout;
    return result;
  });
}
