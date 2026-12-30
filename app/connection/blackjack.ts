import type { Stamped } from "@aceface/engine";
import {
  blackjack,
  createTableRules,
  MARKER_CENTS,
} from "@aceface/engine/blackjack";
import type {
  ClientEvent,
  PlayerAction,
  SeatNumber,
  ServerRejectReason,
  TableRules,
  TableView,
} from "@aceface/engine/blackjack";

import { createLocalTable } from "@/connection/LocalTable";
import type {
  ConnectedGame,
  TableConnection as ConnectionTo,
  TableMessage as MessageOf,
} from "@/connection/TableConnection";

export type BlackjackTypes = {
  readonly seat: SeatNumber;
  readonly action: PlayerAction;
  readonly view: TableView;
  readonly event: ClientEvent;
  readonly reason: ServerRejectReason;
};

export type TableConnection = ConnectionTo<BlackjackTypes>;

export type TableMessage = MessageOf<BlackjackTypes>;

/** Where the player starts. */
export const LOCAL_SEAT: SeatNumber = 3;

/** What a `LocalTable` needs to play blackjack. */
export function localBlackjack(rules: Partial<TableRules> = {}) {
  return {
    game: blackjack,
    rules: createTableRules(rules),
    seat: LOCAL_SEAT,
    markerCents: MARKER_CENTS,
  };
}

/**
 * The message with its times moved from the table's clock onto this page's.
 * They count from when it arrived, so one that took a while opens the round a
 * little late and never early. The events' times go with the view's, since the
 * scene rebuilds the view from them.
 */
export function onOwnClock(
  { sentAt: _sentAt, ...message }: Stamped<TableMessage>,
  aheadMs: number,
): TableMessage {
  const { round, deadline, lastRoundEndedAt } = message.view;
  const view: TableView = {
    ...message.view,
    round: round && {
      ...round,
      opensAt: round.opensAt === null ? null : round.opensAt + aheadMs,
    },
    deadline: deadline && { ...deadline, at: deadline.at + aheadMs },
    lastRoundEndedAt:
      lastRoundEndedAt === null ? null : lastRoundEndedAt + aheadMs,
  };
  return message.kind === "snapshot"
    ? { ...message, view }
    : {
        ...message,
        view,
        events: message.events.map((event) => shiftTimes(event, aheadMs)),
      };
}

function shiftTimes(event: ClientEvent, byMs: number): ClientEvent {
  switch (event.type) {
    case "insuranceOffered":
      return {
        ...event,
        opensAt: event.opensAt + byMs,
        deadlineAt: event.deadlineAt === null ? null : event.deadlineAt + byMs,
      };
    case "turnStarted":
      return {
        ...event,
        opensAt: event.opensAt + byMs,
        deadlineAt: event.deadlineAt + byMs,
      };
    case "roundEnded":
      return { ...event, endedAt: event.endedAt + byMs };
    default:
      return "deadlineAt" in event && event.deadlineAt !== null
        ? { ...event, deadlineAt: event.deadlineAt + byMs }
        : event;
  }
}

export const connectedBlackjack: ConnectedGame<BlackjackTypes> = {
  onOwnClock,
  openLocal: (table) => createLocalTable({ ...localBlackjack(), table }),
};
