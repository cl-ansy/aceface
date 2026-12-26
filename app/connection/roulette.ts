import type { RandomInt } from "@aceface/engine";
import { MARKER_CENTS } from "@aceface/engine/blackjack";
import { createTableRules, POCKETS, roulette } from "@aceface/engine/roulette";
import type {
  ClientEvent,
  PlayerAction,
  SeatNumber,
  ServerRejectReason,
  TableView,
} from "@aceface/engine/roulette";

import type {
  ServerMessage as ServerMessageOf,
  TableConnection as ConnectionTo,
  TableMessage as MessageOf,
} from "@/connection/TableConnection";

export type RouletteTypes = {
  readonly seat: SeatNumber;
  readonly action: PlayerAction;
  readonly view: TableView;
  readonly event: ClientEvent;
  readonly reason: ServerRejectReason;
};

export type TableConnection = ConnectionTo<RouletteTypes>;

export type TableMessage = MessageOf<RouletteTypes>;

export type ServerMessage = ServerMessageOf<RouletteTypes>;

/** Where the player starts. */
export const LOCAL_SEAT: SeatNumber = 1;

/** What a `LocalTable` needs to play roulette. A marker is the same at every game. */
export function localRoulette() {
  return {
    game: roulette,
    rules: createTableRules(),
    seat: LOCAL_SEAT,
    markerCents: MARKER_CENTS,
  };
}

/** A random source that has every spin land on this number, or undefined when it isn't one. */
export function landingOn(number: string | null): RandomInt | undefined {
  const pockets: ReadonlyArray<string | null> = POCKETS;
  const index = pockets.indexOf(number);
  return index === -1 ? undefined : () => index;
}
