import { shuffleCards } from "../shoe.ts";
import type { TableGame } from "../tableGame.ts";
import type { TableEvent } from "./events.ts";
import {
  applyIntent,
  isLate,
  openTable,
  roundResult,
  sitRejection,
  walletChange,
  withTimeLimits,
} from "./host.ts";
import type { HostRejectReason } from "./host.ts";
import type { PlayerAction, RejectReason } from "./intents.ts";
import { canTakeMarker } from "./markers.ts";
import { clientMessageSchema } from "./messages.ts";
import type { SeatNumber } from "./rules.ts";
import type { TableState } from "./state.ts";
import type { StoredTable } from "./storedTable.ts";
import { redactEvent, viewFor } from "./view.ts";
import type { ClientEvent, TableView } from "./view.ts";

export const blackjack: TableGame<
  TableState,
  SeatNumber,
  PlayerAction,
  TableEvent,
  TableView,
  ClientEvent,
  RejectReason | HostRejectReason,
  StoredTable
> = {
  openTable: (rules, now, randomInt) =>
    openTable(rules, now, (cards) => shuffleCards(cards, randomInt)),
  withTimeLimits,
  applyIntent: (state, intent, now, randomInt) =>
    applyIntent(state, intent, now, (cards) => shuffleCards(cards, randomInt)),
  isLate,
  sitRejection,
  canTakeMarker: (state, seat) => canTakeMarker(viewFor(state, []), seat),
  viewFor,
  redactEvent,
  walletChange,
  roundResult,
  clientMessageSchema,
};
