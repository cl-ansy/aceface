import { MARKER_CENTS } from "@aceface/engine";
import type { Stamped } from "@aceface/engine";
import { createTableRules, roulette } from "@aceface/engine/roulette";
import type {
  ClientEvent,
  PlayerAction,
  SeatNumber,
  ServerRejectReason,
  TableView,
} from "@aceface/engine/roulette";

import { createLocalTable } from "@/connection/LocalTable";
import type {
  ConnectedGame,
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

function shiftTimes(event: ClientEvent, byMs: number): ClientEvent {
  if (event.type === "roundEnded") {
    return { ...event, ballLandsAt: event.ballLandsAt + byMs };
  }
  return event.type === "betsSet" && event.deadlineAt !== null
    ? { ...event, deadlineAt: event.deadlineAt + byMs }
    : event;
}

/** The message with its times moved from the table's clock onto this page's. The events' go with the view's, since the scene rebuilds the view from them. */
export function onOwnClock(
  { sentAt: _sentAt, ...message }: Stamped<TableMessage>,
  aheadMs: number,
): TableMessage {
  const { deadline, ballLandsAt } = message.view;
  const view: TableView = {
    ...message.view,
    deadline: deadline && { ...deadline, at: deadline.at + aheadMs },
    ballLandsAt: ballLandsAt === null ? null : ballLandsAt + aheadMs,
  };
  return message.kind === "snapshot"
    ? { ...message, view }
    : {
        ...message,
        view,
        events: message.events.map((event) => shiftTimes(event, aheadMs)),
      };
}

export const connectedRoulette: ConnectedGame<RouletteTypes> = {
  onOwnClock,
  openLocal: (table) => createLocalTable({ ...localRoulette(), table }),
};
