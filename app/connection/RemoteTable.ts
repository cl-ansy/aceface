import type { HostCloseCodes, HostNotice, Stamped } from "@aceface/engine";
import type {
  ClientEvent,
  ClientMessage,
  ServerMessage,
  TableView,
} from "@aceface/engine/blackjack";

import type {
  ConnectionStatus,
  NamesListener,
  SeatNames,
  StatusListener,
  TableConnection,
  TableListener,
  TableMessage,
  Wallet,
  WalletListener,
} from "@/connection/TableConnection";
import type { GuestSession, SignInResult } from "@/session/guestSession";
import type { TableLookup } from "@/session/tableRequests";
import {
  requestBankruptcy,
  requestMarker,
  requestRepayment,
} from "@/session/walletRequests";

export const HEARTBEAT_MS = 20_000;
/** How long a pong can take. A new socket has as long to open and answer its first. */
export const HEARTBEAT_TIMEOUT_MS = 10_000;
export const FIRST_RETRY_MS = 1000;
export const MAX_RETRY_MS = 30_000;
/** How often in a row Turnstile can refuse a visitor before they're asked to try again themselves. */
export const MAX_SIGN_IN_REFUSALS = 3;

/** The table answers this pair without waking up. */
const PING = "ping";
const PONG = "pong";

const TABLE_FULL: HostCloseCodes["tableFull"] = 4001;
const SOCKET_REPLACED: HostCloseCodes["socketReplaced"] = 4002;

/** The statuses that wait for `reconnect`. */
type StoppedStatus = Extract<
  ConnectionStatus,
  | "tableFull"
  | "tableMissing"
  | "openedElsewhere"
  | "signInFailed"
  | "signedOut"
>;

const STOPPED_BY_CLOSE: ReadonlyMap<number, StoppedStatus> = new Map([
  [TABLE_FULL, "tableFull"],
  [SOCKET_REPLACED, "openedElsewhere"],
]);
const STOPPED: ReadonlySet<ConnectionStatus> = new Set<StoppedStatus>([
  "tableFull",
  "tableMissing",
  "openedElsewhere",
  "signInFailed",
  "signedOut",
]);

/** What the table sends, as JSON. */
type WireMessage =
  Stamped<TableMessage> | Exclude<ServerMessage, TableMessage> | HostNotice;

const MESSAGE_KINDS: ReadonlySet<unknown> = new Set<WireMessage["kind"]>([
  "snapshot",
  "update",
  "rejected",
  "tableFull",
  "wallet",
  "names",
]);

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

export type RemoteTableOptions = {
  readonly socketUrl: string;
  /** Asks whether the table exists, or null for one that always does. */
  readonly lookUp: (() => Promise<TableLookup>) | null;
  readonly session: GuestSession;
  readonly win: ConnectionWindow;
  readonly random?: () => number;
};

/**
 * Plays at a table on the server. Every attempt asks for the session first,
 * and then whether a table with a code still exists, since a page can't read why
 * a socket was refused. Only then does it open one, so a socket's player never
 * changes.
 */
export function createRemoteTable({
  socketUrl,
  lookUp,
  session,
  win,
  random = Math.random,
}: RemoteTableOptions): TableConnection {
  let status: ConnectionStatus = "connecting";
  let latestView: TableView | null = null;
  let latestWallet: Wallet | null = null;
  let latestNames: SeatNames | null = null;
  let isClosed = false;
  let socket: WebSocket | null = null;
  /** Stops hearing the current socket. */
  let hearing = new AbortController();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let pongTimer: ReturnType<typeof setTimeout> | undefined;
  /** Set only while waiting to try again, so there's never more than one attempt. */
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  /** Set when the browser came back during an attempt, so if it fails the next one doesn't wait. */
  let isRetryDue = false;
  let refusals = 0;
  const listeners = new Set<TableListener>();
  /** Set while the wallet says the player went bankrupt today. */
  let bankruptDayTimer: ReturnType<typeof setTimeout> | undefined;
  let bankruptDayEndsAt: number | null = null;
  /**
   * The least `performance.now()` minus `sentAt` on this socket. Being on its
   * way only adds to it, so this is the message that took the shortest.
   */
  let leastDelayMs = Infinity;
  /** How far this page's clock is ahead of the table's. */
  let aheadMs = 0;
  const walletListeners = new Set<WalletListener>();
  const namesListeners = new Set<NamesListener>();
  const statusListeners = new Set<StatusListener>();

  function setStatus(next: ConnectionStatus): void {
    if (next === status) {
      return;
    }
    status = next;
    tell(statusListeners, status);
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
      await enterTable();
      return;
    }
    if (result === "signedOut") {
      setStatus("signedOut");
      return;
    }
    if (result === "refused") {
      refusals += 1;
    }
    if (result === "unsupported" || refusals >= MAX_SIGN_IN_REFUSALS) {
      setStatus("signInFailed");
    } else {
      retryLater();
    }
  }

  async function enterTable(): Promise<void> {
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
    const opened = new WebSocket(socketUrl);
    socket = opened;
    leastDelayMs = Infinity;
    hearing = new AbortController();
    const { signal } = hearing;
    opened.addEventListener(
      "open",
      () => {
        // At once, not only for the heartbeat: a close event comes late to a client
        // that hadn't sent anything. https://github.com/cloudflare/workerd/issues/7566
        ping();
        heartbeat = setInterval(() => {
          // Not on the snapshot, or a socket that keeps dropping right after it would be tried every second.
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
        const stopped = STOPPED_BY_CLOSE.get(code);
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
      return;
    }
    let message: WireMessage | null;
    try {
      message = parseMessage(data);
    } catch (error) {
      // oxlint-disable-next-line no-console -- a bug in what the table sent, which nothing else would report
      console.error(error);
      dropSocket();
      retryLater();
      return;
    }
    switch (message?.kind) {
      case undefined:
        return;
      case "tableFull":
        dropSocket();
        setStatus("tableFull");
        return;
      case "wallet":
        setWallet(message.wallet);
        return;
      case "names":
        latestNames = new Map(
          message.names.map(({ seat, name }) => [seat, name]),
        );
        tell(namesListeners, latestNames);
        return;
      case "rejected":
        tell(listeners, message);
        return;
      case "snapshot":
      case "update": {
        leastDelayMs = Math.min(
          leastDelayMs,
          performance.now() - message.sentAt,
        );
        // Through performance.now(), which doesn't jump when the device's clock is
        // set. Where it stops during sleep, the next message has the new least.
        aheadMs = leastDelayMs + Date.now() - performance.now();
        try {
          const received = onOwnClock(message, aheadMs);
          latestView = received.view;
          tell(listeners, received);
        } catch (error) {
          // The app no longer shows the table as it is, so it starts again from a snapshot.
          // oxlint-disable-next-line no-console -- a bug in a listener or the message, which nothing else would report
          console.error(error);
          dropSocket();
          retryLater();
          return;
        }
        if (message.kind === "snapshot") {
          isRetryDue = false;
          setStatus("online");
        }
      }
    }
  }

  /** Tells it even when it's the same as before: after a leave it says the money is back. */
  function setWallet(wallet: Wallet): void {
    latestWallet = wallet;
    bankruptDayEndsAt = wallet.isBankruptToday
      ? nextUtcDay(Date.now() - aheadMs) + aheadMs
      : null;
    checkBankruptDay();
    // Not `wallet`, which is out of date if the day just ended in checkBankruptDay.
    tell(walletListeners, latestWallet);
  }

  /** The table doesn't report a wallet for the day alone, so it's worked out here. */
  function checkBankruptDay(): void {
    clearTimeout(bankruptDayTimer);
    if (latestWallet === null || bankruptDayEndsAt === null) {
      return;
    }
    const leftMs = bankruptDayEndsAt - Date.now();
    if (leftMs > 0) {
      // It can fire early, since a timer drops the fraction of a millisecond.
      bankruptDayTimer = setTimeout(checkBankruptDay, leftMs);
    } else {
      setWallet({ ...latestWallet, isBankruptToday: false });
    }
  }

  /**
   * Sent with the seq of the latest view, so the table can refuse what comes too
   * late. Dropped while disconnected and never sent again: the round has moved on
   * by the time the table is back, and it can't tell a repeat on a new socket.
   */
  function sendMessage(messageAt: (seq: number) => ClientMessage): void {
    if (status === "online" && latestView !== null) {
      socket?.send(JSON.stringify(messageAt(latestView.seq)));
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
      // Its timer can have stood still while the device slept.
      checkBankruptDay();
      checkNow();
    }
  }

  /** Tells a new listener what's current, if anything is, and then every change. */
  function subscribeTo<Value>(
    set: Set<(value: Value) => void>,
    listener: (value: Value) => void,
    current: () => Value | null,
  ): () => void {
    let isSubscribed = true;
    queueMicrotask(() => {
      if (!isSubscribed || isClosed) {
        return;
      }
      set.add(listener);
      const value = current();
      if (value !== null) {
        listener(value);
      }
    });
    return () => {
      isSubscribed = false;
      set.delete(listener);
    };
  }

  win.addEventListener("online", checkNow);
  win.document.addEventListener("visibilitychange", checkWhenVisible);
  void connect();

  return {
    hasTimeLimits: true,
    sit(seat) {
      sendMessage((seq) => ({ type: "sit", seat, seq }));
    },
    send(seat, action) {
      sendMessage((seq) => ({ type: "act", seat, seq, action }));
    },
    subscribe: (listener) =>
      subscribeTo<ServerMessage>(listeners, listener, () =>
        status === "online" && latestView !== null
          ? { kind: "snapshot", view: latestView }
          : null,
      ),
    takeMarker: requestMarker,
    subscribeWallet: (listener) =>
      subscribeTo(walletListeners, listener, () => latestWallet),
    subscribeNames: (listener) =>
      subscribeTo(namesListeners, listener, () => latestNames),
    repayDebt: requestRepayment,
    declareBankruptcy: requestBankruptcy,
    subscribeStatus: (listener) =>
      subscribeTo(statusListeners, listener, () => status),
    reconnect() {
      if (isClosed || !STOPPED.has(status)) {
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
      clearTimeout(bankruptDayTimer);
      win.removeEventListener("online", checkNow);
      win.document.removeEventListener("visibilitychange", checkWhenVisible);
      listeners.clear();
      walletListeners.clear();
      namesListeners.clear();
      statusListeners.clear();
    },
  };
}

function tell<Value>(
  listeners: ReadonlySet<(value: Value) => void>,
  value: Value,
): void {
  for (const listener of listeners) {
    listener(value);
  }
}

/**
 * The message with its times moved from the table's clock onto this page's.
 * They count from when it arrived, so one that took a while opens the round a
 * little late and never early. The events' times go with the view's, since the
 * scene rebuilds the view from them.
 */
function onOwnClock(
  { sentAt: _sentAt, ...message }: Stamped<TableMessage>,
  aheadMs: number,
): TableMessage {
  const { round, deadline } = message.view;
  const view: TableView = {
    ...message.view,
    round: round && {
      ...round,
      opensAt: round.opensAt === null ? null : round.opensAt + aheadMs,
    },
    deadline: deadline && { ...deadline, at: deadline.at + aheadMs },
  };
  return message.kind === "snapshot"
    ? { ...message, view }
    : {
        ...message,
        view,
        events: message.events.map((event) => shiftTimes(event, aheadMs)),
      };
}

function shiftTimes(event: ClientEvent, byMs: number): ClientEvent {
  switch (event.type) {
    case "insuranceOffered":
      return {
        ...event,
        opensAt: event.opensAt + byMs,
        deadlineAt: event.deadlineAt === null ? null : event.deadlineAt + byMs,
      };
    case "turnStarted":
      return {
        ...event,
        opensAt: event.opensAt + byMs,
        deadlineAt: event.deadlineAt + byMs,
      };
    default:
      return "deadlineAt" in event && event.deadlineAt !== null
        ? { ...event, deadlineAt: event.deadlineAt + byMs }
        : event;
  }
}

/** When the UTC day after this time begins. */
function nextUtcDay(time: number): number {
  const date = new Date(time);
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1,
  );
}

/** The table's message, or null for a kind this page is too old to know. */
function parseMessage(data: unknown): WireMessage | null {
  const message: unknown = JSON.parse(String(data));
  return isWireMessage(message) ? message : null;
}

/** The kind is enough to go by, since only our own server is at the other end. */
function isWireMessage(message: unknown): message is WireMessage {
  return (
    typeof message === "object" &&
    message !== null &&
    "kind" in message &&
    MESSAGE_KINDS.has(message.kind)
  );
}
