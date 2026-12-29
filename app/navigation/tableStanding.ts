import type { Store } from "jotai";

import { lookUpTable } from "@/session/tableRequests";
import type { TableLookup } from "@/session/tableRequests";
import { lobbyStoppedAtom, lobbyViewAtom, seatTableAtom } from "@/state/lobby";

import { parseLobbyTable, PERMANENT_TABLES } from "../../apiContract.ts";
import type { LobbyView } from "../../apiContract.ts";

/**
 * Whether you can open a table, or `waiting` until the lobby says. A lobby's
 * table has to be in the lobby you're in, and a closing one takes only those
 * with money there, as the permanent ones do. A page can't read why a table's
 * socket was refused, so one that isn't there would be tried for ever.
 */
export function tableStanding(
  table: string,
  lobby: LobbyView | null,
  seatTable: string | null,
): "open" | "waiting" | "missing" {
  if (PERMANENT_TABLES.includes(table)) {
    if (table === seatTable) {
      return "open";
    }
    return lobby === null ? "waiting" : "missing";
  }
  if (parseLobbyTable(table) === null) {
    return "open";
  }
  if (lobby === null) {
    return "waiting";
  }
  const listed = lobby.tables.find(({ name }) => name === table);
  return listed !== undefined && (!listed.isClosing || table === seatTable)
    ? "open"
    : "missing";
}

/** Says whether a table exists, a lobby's by the last the page heard from the lobby. A lobby that's full to you still has the table you were at. */
export function createTableLookup(
  store: Store,
): (table: string) => Promise<TableLookup> {
  return async (table) => {
    if (parseLobbyTable(table) === null) {
      return lookUpTable(table);
    }
    switch (store.get(lobbyStoppedAtom)) {
      case "lobbyFull":
        return { kind: "found", code: table };
      case "lobbyGone":
        return { kind: "missing" };
      default:
    }
    switch (
      tableStanding(table, store.get(lobbyViewAtom), store.get(seatTableAtom))
    ) {
      case "open":
        return { kind: "found", code: table };
      case "waiting":
        return { kind: "failed", reason: "noAnswer" };
      case "missing":
        return { kind: "missing" };
    }
  };
}
