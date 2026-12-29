import { vi } from "vitest";

import type { LobbyConnection, LobbyListener } from "@/connection/RemoteLobby";
import type {
  ConnectionStatus,
  StatusListener,
} from "@/connection/TableConnection";

import { gameAt } from "../../../apiContract.ts";
import type { LobbyTableView, LobbyView } from "../../../apiContract.ts";

/** An open table with nobody at it, unless the test says otherwise. */
export function lobbyTable(
  name: string,
  table: Partial<LobbyTableView> = {},
): LobbyTableView {
  return {
    name,
    game: gameAt(name),
    minBetCents: 500,
    seats: 7,
    phase: null,
    isClosing: false,
    taken: [],
    ...table,
  };
}

/** A lobby with a table of each game, unless the test says otherwise. */
export function lobbyView(
  code: string,
  {
    people = [],
    tables = [
      lobbyTable(`${code}-blackjack-1`),
      lobbyTable(`${code}-roulette-1`),
    ],
  }: Partial<Pick<LobbyView, "people" | "tables">> = {},
): LobbyView {
  return { kind: "lobby", code, people, tables };
}

/** A lobby's connection that goes nowhere: the test says what the server sends. */
export function fakeLobby() {
  const listeners = new Set<LobbyListener>();
  const statusListeners = new Set<StatusListener>();
  const connection: LobbyConnection = {
    enter: vi.fn(),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeStatus(listener) {
      statusListeners.add(listener);
      listener("connecting");
      return () => statusListeners.delete(listener);
    },
    reconnect: vi.fn(),
    close: vi.fn(),
  };
  return {
    connection,
    send: (view: LobbyView) => {
      for (const listener of listeners) {
        listener(view);
      }
    },
    status: (status: ConnectionStatus) => {
      for (const listener of statusListeners) {
        listener(status);
      }
    },
  };
}
