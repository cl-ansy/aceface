import { createRemoteTable } from "@/connection/RemoteTable";
import type { ConnectionWindow } from "@/connection/RemoteTable";
import type {
  ConnectedGame,
  GameTypes,
  TableConnection,
} from "@/connection/TableConnection";
import { tableAt } from "@/connection/tablePath";
import type { Account } from "@/session/account";
import { createGuestSession } from "@/session/guestSession";
import { findTable } from "@/session/tableRequests";
import { requestTurnstileToken, turnstileSiteKey } from "@/session/turnstile";

import { PERMANENT_TABLES, tableSocketPath } from "../../apiContract.ts";

const REMOTE_CONNECTION = "remote";
const LOCAL_CONNECTION = "local";

/** The parts of a window this reads, so tests can pass a stub. */
type PageWindow = ConnectionWindow & {
  readonly location: Pick<Location, "hostname" | "origin" | "pathname">;
};

/** `onAccount` hears who the player is. A local table has no accounts, so it never does. */
export function createTableConnection<Game extends GameTypes>(
  win: PageWindow,
  { onOwnClock, openLocal }: ConnectedGame<Game>,
  onAccount: (account: Account | null) => void,
): TableConnection<Game> {
  const { hostname, origin, pathname } = win.location;
  const table = tableAt(pathname);
  const kind = import.meta.env.VITE_TABLE_CONNECTION ?? REMOTE_CONNECTION;
  if (kind === LOCAL_CONNECTION) {
    return openLocal(table);
  }
  if (kind !== REMOTE_CONNECTION) {
    throw new Error(`Unknown VITE_TABLE_CONNECTION: ${kind}`);
  }
  return createRemoteTable<Game>({
    // http becomes ws, and https wss.
    socketUrl: `${origin.replace(/^http/, "ws")}${tableSocketPath(table)}`,
    lookUp: PERMANENT_TABLES.includes(table) ? null : () => findTable(table),
    session: createGuestSession(
      (signal) => requestTurnstileToken(turnstileSiteKey(hostname), { signal }),
      onAccount,
    ),
    win,
    onOwnClock,
  });
}
