import { createRemoteTable } from "@/connection/RemoteTable";
import { connectionKind } from "@/connection/connectionKind";
import { serverSocketUrl } from "@/connection/serverSocket";
import type { ConnectionWindow } from "@/connection/serverSocket";
import type {
  ConnectedGame,
  GameTypes,
  TableConnection,
} from "@/connection/TableConnection";
import type { Account } from "@/session/account";
import { createGuestSession } from "@/session/guestSession";
import { findTable } from "@/session/tableRequests";
import { requestTurnstileToken, turnstileSiteKey } from "@/session/turnstile";

import { PERMANENT_TABLES, tableSocketPath } from "../../apiContract.ts";

/** The parts of a window this reads, so tests can pass a stub. */
export type PageWindow = ConnectionWindow & {
  readonly location: Pick<Location, "hostname" | "origin">;
};

/** The address can already be another table's, so it takes the one to connect to. `onAccount` hears who the player is. A local table has no accounts, so it never does. */
export function createTableConnection<Game extends GameTypes>(
  win: PageWindow,
  table: string,
  { onOwnClock, openLocal }: ConnectedGame<Game>,
  onAccount: (account: Account | null) => void,
): TableConnection<Game> {
  const { hostname, origin } = win.location;
  if (connectionKind() === "local") {
    return openLocal(table);
  }
  return createRemoteTable<Game>({
    socketUrl: serverSocketUrl(origin, tableSocketPath(table)),
    lookUp: PERMANENT_TABLES.includes(table) ? null : () => findTable(table),
    session: createGuestSession(
      (signal) => requestTurnstileToken(turnstileSiteKey(hostname), { signal }),
      onAccount,
    ),
    win,
    onOwnClock,
  });
}
