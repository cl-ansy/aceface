import { createRemoteTable } from "@/connection/RemoteTable";
import { connectionKind } from "@/connection/connectionKind";
import { serverSocketUrl } from "@/connection/serverSocket";
import type { ConnectionWindow } from "@/connection/serverSocket";
import type {
  ConnectedGame,
  GameTypes,
  TableConnection,
} from "@/connection/TableConnection";
import type { GuestSession } from "@/session/guestSession";
import type { TableLookup } from "@/session/tableRequests";

import { tableSocketPath } from "../../apiContract.ts";

/** The parts of a window this reads, so tests can pass a stub. */
export type PageWindow = ConnectionWindow & {
  readonly location: Pick<Location, "origin">;
};

/** What the page gives each table it opens on the server. A local one uses neither. */
export type ServerAccess = {
  /** The page's own, which outlives the table. */
  readonly session: GuestSession;
  /** Says whether a table exists. */
  readonly lookUp: (table: string) => Promise<TableLookup>;
};

/** The address can already be another table's, so it takes the one to connect to. */
export function createTableConnection<Game extends GameTypes>(
  win: PageWindow,
  table: string,
  { onOwnClock, openLocal }: ConnectedGame<Game>,
  { session, lookUp }: ServerAccess,
): TableConnection<Game> {
  if (connectionKind() === "local") {
    return openLocal(table);
  }
  return createRemoteTable<Game>({
    socketUrl: serverSocketUrl(win.location.origin, tableSocketPath(table)),
    lookUp: () => lookUp(table),
    session,
    win,
    onOwnClock,
  });
}
