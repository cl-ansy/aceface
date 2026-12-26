import type { TableGame } from "../tableGame.ts";
import type { TableEvent } from "./events.ts";
import {
  canTakeMarker,
  isLate,
  roundResult,
  sitRejection,
  walletChange,
  withTimeLimits,
} from "./host.ts";
import type { HostRejectReason } from "./host.ts";
import type { PlayerAction, RejectReason } from "./intents.ts";
import { clientMessageSchema } from "./messages.ts";
import { reduce } from "./reducer.ts";
import type { SeatNumber } from "./rules.ts";
import { createTable } from "./state.ts";
import type { TableState } from "./state.ts";
import { redactEvent, viewFor } from "./view.ts";
import type { ClientEvent, TableView } from "./view.ts";

export const roulette: TableGame<
  TableState,
  SeatNumber,
  PlayerAction,
  TableEvent,
  TableView,
  ClientEvent,
  RejectReason | HostRejectReason,
  // Needs a stored type of its own, as blackjack's `StoredTable` is, before the first table is stored.
  TableState
> = {
  openTable: createTable,
  withTimeLimits,
  applyIntent: reduce,
  isLate,
  sitRejection,
  canTakeMarker,
  viewFor,
  redactEvent,
  walletChange,
  roundResult,
  clientMessageSchema,
};
