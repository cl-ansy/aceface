import { connectionKind } from "@/connection/connectionKind";
import type { PageWindow } from "@/connection/createTableConnection";
import { createRemoteLobby } from "@/connection/RemoteLobby";
import type { LobbyConnection } from "@/connection/RemoteLobby";
import type { GuestSession } from "@/session/guestSession";

/** The page's one connection to a lobby, or null when it plays in the browser, which has no lobbies. */
export function createLobbyConnection(
  win: PageWindow,
  session: GuestSession,
): LobbyConnection | null {
  return connectionKind() === "local"
    ? null
    : createRemoteLobby({ origin: win.location.origin, session, win });
}
