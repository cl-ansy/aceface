import { createLocalTable } from "@/connection/LocalTable";
import { createRemoteTable } from "@/connection/RemoteTable";
import type { ConnectionWindow } from "@/connection/RemoteTable";
import type { TableConnection } from "@/connection/TableConnection";
import { createGuestSession } from "@/session/guestSession";
import { requestTurnstileToken, turnstileSiteKey } from "@/session/turnstile";

const REMOTE_CONNECTION = "remote";
const LOCAL_CONNECTION = "local";
const TABLE_SOCKET_PATH = "/table/main/socket";

/** The parts of a window this reads, so tests can pass a stub. */
type PageWindow = ConnectionWindow & {
  readonly location: { readonly hostname: string; readonly origin: string };
};

export function createTableConnection(win: PageWindow): TableConnection {
  const kind = import.meta.env.VITE_TABLE_CONNECTION ?? REMOTE_CONNECTION;
  if (kind === LOCAL_CONNECTION) {
    return createLocalTable();
  }
  if (kind !== REMOTE_CONNECTION) {
    throw new Error(`Unknown VITE_TABLE_CONNECTION: ${kind}`);
  }
  const { hostname, origin } = win.location;
  return createRemoteTable({
    // http becomes ws, and https wss.
    socketUrl: `${origin.replace(/^http/, "ws")}${TABLE_SOCKET_PATH}`,
    session: createGuestSession(() =>
      requestTurnstileToken(turnstileSiteKey(hostname)),
    ),
    win,
  });
}
