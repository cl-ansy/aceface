import { createFeed } from "@/connection/feed";
import { createServerSocket, serverSocketUrl } from "@/connection/serverSocket";
import type { ServerSocketOptions } from "@/connection/serverSocket";
import type {
  StatusListener,
  StoppedStatus,
} from "@/connection/TableConnection";

import {
  LOBBY_CLOSE_CODES,
  lobbyMessageSchema,
  lobbySocketPath,
} from "../../apiContract.ts";
import type { LobbyView } from "../../apiContract.ts";

const STOPPED_BY_CLOSE: ReadonlyMap<number, StoppedStatus> = new Map([
  [LOBBY_CLOSE_CODES.replaced, "openedElsewhere"],
]);

const LOBBY_KIND: LobbyView["kind"] = "lobby";

export type LobbyListener = (view: LobbyView) => void;

export type LobbyConnection = {
  /**
   * Goes to a lobby by its code, or stays in the one you're in for null, which
   * is any with room when you're in none. The server puts you in another when
   * it's full or has closed, and the view's `code` says which. Nothing connects
   * before the first call. While stopped, it's where `reconnect` goes.
   */
  enter(code: string | null): void;
  /** The whole lobby: once on subscribing, if it's known, then each time it changes. The last one stays while the connection is down. */
  subscribe(listener: LobbyListener): () => void;
  /** How the connection stands: once on subscribing, then on every change. */
  subscribeStatus(listener: StatusListener): () => void;
  /** Tries again after a status that waits for it. Does nothing otherwise. */
  reconnect(): void;
  close(): void;
};

export type RemoteLobbyOptions = Pick<
  ServerSocketOptions,
  "session" | "win" | "random"
> & {
  readonly origin: string;
};

/** Is in one lobby at a time, and asks for that one again whenever it reconnects, so a group that a deploy drops comes back together. */
export function createRemoteLobby({
  origin,
  session,
  win,
  random,
}: RemoteLobbyOptions): LobbyConnection {
  /** What the next socket asks for: the lobby you're in, or else the one you're on your way to. Undefined before the first `enter`. */
  let code: string | null | undefined;
  let latestView: LobbyView | null = null;
  const views = createFeed(() => latestView);
  const socket = createServerSocket({
    socketUrl: () => serverSocketUrl(origin, lobbySocketPath(code ?? null)),
    // The server always has a lobby to put the player in.
    lookUp: null,
    session,
    win,
    stoppedByClose: STOPPED_BY_CLOSE,
    onMessage: receive,
    random,
  });

  function receive(data: unknown): void {
    try {
      const message: unknown = JSON.parse(String(data));
      if (!isLobbyMessage(message)) {
        return;
      }
      latestView = lobbyMessageSchema.parse(message);
      code = latestView.code;
      views.tell(latestView);
    } catch (error) {
      socket.fail(error);
      return;
    }
    socket.setOnline();
  }

  return {
    enter(wanted) {
      if (code !== undefined && (wanted === null || wanted === code)) {
        return;
      }
      code = wanted;
      socket.open();
    },
    subscribe: views.subscribe,
    subscribeStatus: socket.subscribeStatus,
    reconnect: socket.reconnect,
    close() {
      socket.close();
      views.close();
    },
  };
}

/** False for a kind this page is too old to know. */
function isLobbyMessage(message: unknown): boolean {
  return (
    typeof message === "object" &&
    message !== null &&
    "kind" in message &&
    message.kind === LOBBY_KIND
  );
}
