import { createFeed } from "@/connection/feed";
import { isStopped } from "@/connection/TableConnection";
import type {
  ConnectionStatus,
  StatusListener,
  StoppedStatus,
} from "@/connection/TableConnection";
import type { GuestSession, SignInResult } from "@/session/guestSession";
import type { TableLookup } from "@/session/tableRequests";

export const HEARTBEAT_MS = 20_000;
/** How long a pong can take. A new socket has as long to open and answer its first. */
export const HEARTBEAT_TIMEOUT_MS = 10_000;
export const FIRST_RETRY_MS = 1000;
export const MAX_RETRY_MS = 30_000;
/**
 * How many tries can end `refused`, with no sign-in in between, before the
 * visitor is asked to try again themselves. Turnstile not loading or not
 * answering counts. An `unreachable` try neither counts nor starts the count
 * over.
 */
export const MAX_SIGN_IN_REFUSALS = 3;

/** The server answers this pair without waking the object up. */
const PING = "ping";
const PONG = "pong";

type Listenable = {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
};

/** The parts of a window this reads, so tests can pass a stub. */
export type ConnectionWindow = Listenable & {
  readonly document: Listenable & {
    readonly visibilityState: DocumentVisibilityState;
  };
};

export type ServerSocketOptions = {
  /** Asked as each socket opens. */
  readonly socketUrl: () => string;
  /** Asks whether there's anything at the other end, or null for what always is. */
  readonly lookUp: (() => Promise<TableLookup>) | null;
  readonly session: GuestSession;
  readonly win: ConnectionWindow;
  /** The closes that nothing tries again after. */
  readonly stoppedByClose: ReadonlyMap<number, StoppedStatus>;
  /** Hears each new socket before anything it says. */
  readonly onSocket?: () => void;
  /** Hears everything but pongs. */
  readonly onMessage: (data: unknown) => void;
  readonly random?: () => number;
};

export type ServerSocket = {
  readonly status: () => ConnectionStatus;
  readonly subscribeStatus: (listener: StatusListener) => () => void;
  /**
   * Starts the first attempt, or drops the socket for a new one without a wait.
   * An attempt that has no socket yet carries on, and one that has stopped
   * waits for `reconnect`.
   */
  readonly open: () => void;
  /** Dropped while there's no socket. */
  readonly send: (message: string) => void;
  /** Says that what the page shows is now the server's, unless what heard it has dropped the socket. */
  readonly setOnline: () => void;
  /** Gives up on a socket whose message couldn't be used, and tries again. */
  readonly fail: (error: unknown) => void;
  /** Drops the socket, and nothing tries again until `reconnect`. */
  readonly stop: (status: StoppedStatus) => void;
  /** Tries again after a status that waits for it. Does nothing otherwise. */
  readonly reconnect: () => void;
  readonly close: () => void;
};

export function serverSocketUrl(origin: string, path: string): string {
  // http becomes ws, and https wss.
  return `${origin.replace(/^http/, "ws")}${path}`;
}

/**
 * Keeps a socket to the server. Every attempt asks for the session first, and
 * then whether what it's for still exists, since a page can't read why a socket
 * was refused. Only then does it open one, so a socket's player never changes.
 */
export function createServerSocket({
  socketUrl,
  lookUp,
  session,
  win,
  stoppedByClose,
  onSocket,
  onMessage,
  random = Math.random,
}: ServerSocketOptions): ServerSocket {
  let status: ConnectionStatus = "connecting";
  let isClosed = false;
  let socket: WebSocket | null = null;
  /** Stops hearing the current socket. */
  let hearing = new AbortController();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let pongTimer: ReturnType<typeof setTimeout> | undefined;
  /** Set only while waiting to try again, so there's never more than one attempt. */
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Whether there has been an attempt. */
  let isStarted = false;
  let failures = 0;
  /** Set when the browser came back during an attempt, so if it fails the next one doesn't wait. */
  let isRetryDue = false;
  let refusals = 0;
  const statuses = createFeed(() => status);

  function setStatus(next: ConnectionStatus): void {
    if (next === status) {
      return;
    }
    status = next;
    statuses.tell(status);
  }

  async function connect(): Promise<void> {
    clearTimeout(retryTimer);
    retryTimer = undefined;
    isRetryDue = false;
    let result: SignInResult;
    try {
      result = await session.signIn();
    } catch (error) {
      // oxlint-disable-next-line no-console -- a bug in signing in, which nothing else would report
      console.error(error);
      result = "unreachable";
    }
    if (isClosed) {
      return;
    }
    if (result === "signedIn") {
      refusals = 0;
      await enter();
      return;
    }
    if (result === "signedOut" || result === "banned") {
      setStatus(result);
      return;
    }
    if (result === "unsupported") {
      setStatus("unsupportedBrowser");
      return;
    }
    if (result === "refused") {
      refusals += 1;
    }
    if (refusals >= MAX_SIGN_IN_REFUSALS) {
      setStatus("checkFailed");
    } else {
      retryLater();
    }
  }

  async function enter(): Promise<void> {
    let lookup: TableLookup | undefined;
    try {
      lookup = await lookUp?.();
    } catch (error) {
      // oxlint-disable-next-line no-console -- a bug in the lookup, which nothing else would report
      console.error(error);
      lookup = { kind: "failed", reason: "failed" };
    }
    if (isClosed) {
      return;
    }
    if (lookup?.kind === "missing") {
      setStatus("tableMissing");
    } else if (lookup?.kind === "failed") {
      retryLater();
    } else {
      openSocket();
    }
  }

  function retryLater(): void {
    const waitMs = isRetryDue
      ? 0
      : Math.min(FIRST_RETRY_MS * 2 ** failures, MAX_RETRY_MS);
    failures += 1;
    // A deploy drops everyone at once, so they don't all come back at once.
    retryTimer = setTimeout(
      () => void connect(),
      waitMs * (0.5 + random() / 2),
    );
    // Last, since a listener can throw, or close the connection and its timer.
    setStatus("reconnecting");
  }

  function openSocket(): void {
    const opened = new WebSocket(socketUrl());
    socket = opened;
    onSocket?.();
    hearing = new AbortController();
    const { signal } = hearing;
    opened.addEventListener(
      "open",
      () => {
        // At once, not only for the heartbeat: a close event comes late to a client
        // that hadn't sent anything. https://github.com/cloudflare/workerd/issues/7566
        ping();
        heartbeat = setInterval(() => {
          // Not on the first message, or a socket that keeps dropping right after it would be tried every second.
          failures = 0;
          ping();
        }, HEARTBEAT_MS);
      },
      { signal },
    );
    opened.addEventListener("message", ({ data }) => receive(data), { signal });
    opened.addEventListener(
      "close",
      ({ code }) => {
        dropSocket();
        const stopped = stoppedByClose.get(code);
        if (stopped === undefined) {
          retryLater();
        } else {
          setStatus(stopped);
        }
      },
      { signal },
    );
    expectPong();
  }

  function dropSocket(): void {
    hearing.abort();
    clearInterval(heartbeat);
    clearTimeout(pongTimer);
    pongTimer = undefined;
    socket?.close();
    socket = null;
  }

  function ping(): void {
    socket?.send(PING);
    expectPong();
  }

  function expectPong(): void {
    pongTimer ??= setTimeout(() => {
      // Its close event can take as long again on a dead network.
      dropSocket();
      retryLater();
    }, HEARTBEAT_TIMEOUT_MS);
  }

  function receive(data: unknown): void {
    if (data === PONG) {
      clearTimeout(pongTimer);
      pongTimer = undefined;
    } else {
      onMessage(data);
    }
  }

  /** Tries now instead of waiting, or once the attempt under way fails, or finds out whether the socket outlived a sleep. */
  function checkNow(): void {
    if (retryTimer !== undefined) {
      void connect();
      return;
    }
    if (status !== "online") {
      isRetryDue = true;
    }
    if (socket?.readyState === WebSocket.OPEN) {
      ping();
    }
  }

  function checkWhenVisible(): void {
    if (win.document.visibilityState === "visible") {
      checkNow();
    }
  }

  win.addEventListener("online", checkNow);
  win.document.addEventListener("visibilitychange", checkWhenVisible);

  return {
    status: () => status,
    subscribeStatus: statuses.subscribe,
    open() {
      const isAttempting =
        isStarted && socket === null && retryTimer === undefined;
      if (isClosed || isAttempting || isStopped(status)) {
        return;
      }
      isStarted = true;
      dropSocket();
      setStatus("connecting");
      void connect();
    },
    send(message) {
      socket?.send(message);
    },
    setOnline() {
      if (socket === null) {
        return;
      }
      isRetryDue = false;
      setStatus("online");
    },
    fail(error) {
      // oxlint-disable-next-line no-console -- a bug in a message or in what listens to it, which nothing else would report
      console.error(error);
      dropSocket();
      retryLater();
    },
    stop(stopped) {
      dropSocket();
      setStatus(stopped);
    },
    reconnect() {
      if (isClosed || !isStopped(status)) {
        return;
      }
      failures = 0;
      refusals = 0;
      setStatus("connecting");
      void connect();
    },
    close() {
      isClosed = true;
      dropSocket();
      clearTimeout(retryTimer);
      win.removeEventListener("online", checkNow);
      win.document.removeEventListener("visibilitychange", checkWhenVisible);
      statuses.close();
    },
  };
}
