import { createFeed } from "@/connection/feed";
import { createServerSocket, serverSocketUrl } from "@/connection/serverSocket";
import type {
  ServerSocket,
  ServerSocketOptions,
} from "@/connection/serverSocket";
import { isLobbyRefusal, isStopped } from "@/connection/TableConnection";
import type {
  ConnectionStatus,
  LobbyRefusal,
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
  [LOBBY_CLOSE_CODES.closed, "lobbyGone"],
  [LOBBY_CLOSE_CODES.full, "lobbyFull"],
]);

const LOBBY_KIND: LobbyView["kind"] = "lobby";

export type LobbyListener = (view: LobbyView) => void;
export type RefusalListener = (refusal: LobbyRefusal) => void;

export type LobbyConnection = {
  /**
   * Goes to a lobby by its code, or stays in the one you're in for null, which
   * is any with room when you're in none. You're in the one you were in until
   * the next lets you in. Nothing connects before the first call. While stopped
   * for anything but a refusal, it's where `reconnect` goes.
   */
  enter(code: string | null): void;
  /** The whole lobby: once on subscribing, if it's known, then each time it changes. The last one stays while the connection is down. */
  subscribe(listener: LobbyListener): () => void;
  /** How the connection stands: once on subscribing, then on every change. A refusal is a status only when it leaves you in no lobby. */
  subscribeStatus(listener: StatusListener): () => void;
  /** Hears why a lobby wouldn't have you when you're still in the one you were in. */
  subscribeRefusals(listener: RefusalListener): () => void;
  /** Tries again after a status that waits for it. Does nothing otherwise. */
  reconnect(): void;
};

export type RemoteLobbyOptions = Pick<
  ServerSocketOptions,
  "session" | "win" | "random"
> & {
  readonly origin: string;
};

type Visit = {
  readonly socket: ServerSocket;
  /** What its next socket asks for, or null for any lobby. */
  code: string | null;
  /** Whether the lobby has let you in and hasn't turned you away since. */
  isIn: boolean;
};

/** Is in one lobby at a time, and asks for that one again whenever it reconnects, so a group that a deploy drops comes back together. */
export function createRemoteLobby({
  origin,
  session,
  win,
  random,
}: RemoteLobbyOptions): LobbyConnection {
  let status: ConnectionStatus = "connecting";
  let latestView: LobbyView | null = null;
  /** The lobby you're in, or the one you're on your way to. Null before the first `enter`. */
  let current: Visit | null = null;
  /** The lobby you're in while `current` is one you're on your way to. */
  let held: Visit | null = null;
  const views = createFeed(() => latestView);
  const statuses = createFeed(() => status);
  const refusals = createFeed<LobbyRefusal>(() => null);

  function setStatus(next: ConnectionStatus): void {
    if (next !== status) {
      status = next;
      statuses.tell(status);
    }
  }

  function visit(code: string | null): Visit {
    const socket = createServerSocket({
      socketUrl: () => serverSocketUrl(origin, lobbySocketPath(visited.code)),
      // A lobby says itself why it won't have you.
      lookUp: null,
      session,
      win,
      stoppedByClose: STOPPED_BY_CLOSE,
      onMessage: (data) => receive(visited, data),
      random,
    });
    const visited: Visit = { socket, code, isIn: false };
    socket.subscribeStatus((next) => hearStatus(visited, next));
    return visited;
  }

  function hearStatus(visited: Visit, next: ConnectionStatus): void {
    if (isStopped(next)) {
      visited.isIn = false;
    }
    if (visited === held && isLobbyRefusal(next)) {
      visited.socket.close();
      held = null;
    }
    if (visited !== current) {
      return;
    }
    if (isLobbyRefusal(next) && held !== null) {
      goBackTo(held);
      refusals.tell(next);
      return;
    }
    setStatus(next);
  }

  function goBackTo(visited: Visit): void {
    current?.socket.close();
    current = visited;
    held = null;
    setStatus(visited.socket.status());
  }

  function receive(visited: Visit, data: unknown): void {
    try {
      const message: unknown = JSON.parse(String(data));
      if (!isLobbyMessage(message)) {
        return;
      }
      const view = lobbyMessageSchema.parse(message);
      visited.code = view.code;
      visited.isIn = true;
      if (visited === current) {
        held?.socket.close();
        held = null;
      }
      latestView = view;
      views.tell(view);
    } catch (error) {
      visited.socket.fail(error);
      return;
    }
    visited.socket.setOnline();
  }

  return {
    enter(wanted) {
      const isRefused = isLobbyRefusal(status);
      if (current !== null && isStopped(status) && !isRefused) {
        current.code = wanted ?? current.code;
        return;
      }
      if (held !== null && (wanted === null || wanted === held.code)) {
        goBackTo(held);
        return;
      }
      if (
        current !== null &&
        !isRefused &&
        (wanted === null || wanted === current.code)
      ) {
        return;
      }
      if (held === null && current?.isIn === true) {
        held = current;
      } else {
        current?.socket.close();
      }
      current = visit(wanted);
      setStatus("connecting");
      current.socket.open();
    },
    subscribe: views.subscribe,
    subscribeStatus: statuses.subscribe,
    subscribeRefusals: refusals.subscribe,
    reconnect() {
      current?.socket.reconnect();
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
