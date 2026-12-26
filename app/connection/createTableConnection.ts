import { localBlackjack, onOwnClock } from "@/connection/blackjack";
import type { BlackjackTypes, TableConnection } from "@/connection/blackjack";
import { createLocalTable } from "@/connection/LocalTable";
import { createRemoteTable } from "@/connection/RemoteTable";
import type { ConnectionWindow } from "@/connection/RemoteTable";
import { MAIN_TABLE, tableAt } from "@/connection/tablePath";
import type { Account } from "@/session/account";
import { createGuestSession } from "@/session/guestSession";
import { findTable } from "@/session/tableRequests";
import { requestTurnstileToken, turnstileSiteKey } from "@/session/turnstile";

import { tableSocketPath } from "../../apiContract.ts";

const REMOTE_CONNECTION = "remote";
const LOCAL_CONNECTION = "local";

/** The parts of a window this reads, so tests can pass a stub. */
type PageWindow = ConnectionWindow & {
  readonly location: Pick<Location, "hostname" | "origin" | "pathname">;
};

/** `onAccount` hears who the player is. A local table has no accounts, so it never does. */
export function createTableConnection(
  win: PageWindow,
  onAccount: (account: Account | null) => void,
): TableConnection {
  const kind = import.meta.env.VITE_TABLE_CONNECTION ?? REMOTE_CONNECTION;
  if (kind === LOCAL_CONNECTION) {
    return createLocalTable(localBlackjack());
  }
  if (kind !== REMOTE_CONNECTION) {
    throw new Error(`Unknown VITE_TABLE_CONNECTION: ${kind}`);
  }
  const { hostname, origin, pathname } = win.location;
  const table = tableAt(pathname);
  return createRemoteTable<BlackjackTypes>({
    // http becomes ws, and https wss.
    socketUrl: `${origin.replace(/^http/, "ws")}${tableSocketPath(table)}`,
    lookUp: table === MAIN_TABLE ? null : () => findTable(table),
    session: createGuestSession(
      (signal) => requestTurnstileToken(turnstileSiteKey(hostname), { signal }),
      onAccount,
    ),
    win,
    onOwnClock,
  });
}
