import type {
  GameClientMessage,
  HostCloseCodes,
  HostNotice,
  Stamped,
} from "@aceface/engine";

import { createFeed } from "@/connection/feed";
import { createServerSocket } from "@/connection/serverSocket";
import type { ServerSocketOptions } from "@/connection/serverSocket";
import type {
  ConnectedGame,
  GameTypes,
  SeatNames,
  ServerMessage,
  StoppedStatus,
  TableConnection,
  TableMessage,
  Wallet,
} from "@/connection/TableConnection";
import {
  requestBankruptcy,
  requestMarker,
  requestRepayment,
} from "@/session/walletRequests";

import { REMOVED_CLOSE_CODE } from "../../apiContract.ts";

const TABLE_FULL: HostCloseCodes["tableFull"] = 4001;
const SOCKET_REPLACED: HostCloseCodes["socketReplaced"] = 4002;

const STOPPED_BY_CLOSE: ReadonlyMap<number, StoppedStatus> = new Map([
  [TABLE_FULL, "tableFull"],
  [SOCKET_REPLACED, "openedElsewhere"],
  [REMOVED_CLOSE_CODE, "removed"],
]);

/** What the table sends, as JSON. */
type WireMessage<Game extends GameTypes> =
  | Stamped<TableMessage<Game>>
  | Exclude<ServerMessage<Game>, TableMessage<Game>>
  | HostNotice;

const MESSAGE_KINDS = {
  snapshot: true,
  update: true,
  rejected: true,
  tableFull: true,
  wallet: true,
  names: true,
} satisfies Record<WireMessage<GameTypes>["kind"], true>;

export type RemoteTableOptions<Game extends GameTypes> = Pick<
  ServerSocketOptions,
  "lookUp" | "session" | "win" | "random"
> & {
  readonly socketUrl: string;
  readonly onOwnClock: ConnectedGame<Game>["onOwnClock"];
};

/** Plays at a table on the server. */
export function createRemoteTable<Game extends GameTypes>({
  socketUrl,
  lookUp,
  session,
  win,
  onOwnClock,
  random,
}: RemoteTableOptions<Game>): TableConnection<Game> {
  let latestView: Game["view"] | null = null;
  let latestWallet: Wallet | null = null;
  let latestNames: SeatNames | null = null;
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
  const socket = createServerSocket({
    socketUrl: () => socketUrl,
    lookUp,
    session,
    win,
    stoppedByClose: STOPPED_BY_CLOSE,
    onSocket: () => {
      leastDelayMs = Infinity;
    },
    onMessage: receive,
    random,
  });
  const messages = createFeed<ServerMessage<Game>>(() =>
    socket.status() === "online" && latestView !== null
      ? { kind: "snapshot", view: latestView, aheadMs }
      : null,
  );
  const wallets = createFeed(() => latestWallet);
  const names = createFeed(() => latestNames);

  function receive(data: unknown): void {
    let message: WireMessage<Game> | null;
    try {
      message = parseMessage(data);
    } catch (error) {
      socket.fail(error);
      return;
    }
    switch (message?.kind) {
      case undefined:
        return;
      case "tableFull":
        socket.stop("tableFull");
        return;
      case "wallet":
        setWallet(message.wallet);
        return;
      case "names":
        latestNames = new Map(
          message.names.map(({ seat, ...player }) => [seat, player]),
        );
        names.tell(latestNames);
        return;
      case "rejected":
        messages.tell(message);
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
          messages.tell({ ...received, aheadMs });
        } catch (error) {
          // The app no longer shows the table as it is, so it starts again from a snapshot.
          socket.fail(error);
          return;
        }
        if (message.kind === "snapshot") {
          socket.setOnline();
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
    wallets.tell(latestWallet);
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
  function sendMessage(
    messageAt: (seq: number) => GameClientMessage<Game["seat"], Game["action"]>,
  ): void {
    if (socket.status() === "online" && latestView !== null) {
      socket.send(JSON.stringify(messageAt(latestView.seq)));
    }
  }

  // Its timer can have stood still while the device slept.
  win.document.addEventListener("visibilitychange", checkBankruptDay);
  socket.open();

  return {
    hasTimeLimits: true,
    sit(seat) {
      sendMessage((seq) => ({ type: "sit", seat, seq }));
    },
    send(seat, action) {
      sendMessage((seq) => ({ type: "act", seat, seq, action }));
    },
    subscribe: messages.subscribe,
    takeMarker: requestMarker,
    subscribeWallet: wallets.subscribe,
    subscribeNames: names.subscribe,
    repayDebt: requestRepayment,
    declareBankruptcy: requestBankruptcy,
    subscribeStatus: socket.subscribeStatus,
    reconnect: socket.reconnect,
    close() {
      socket.close();
      clearTimeout(bankruptDayTimer);
      win.document.removeEventListener("visibilitychange", checkBankruptDay);
      messages.close();
      wallets.close();
      names.close();
    },
  };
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
function parseMessage<Game extends GameTypes>(
  data: unknown,
): WireMessage<Game> | null {
  const message: unknown = JSON.parse(String(data));
  return isWireMessage<Game>(message) ? message : null;
}

/** The kind is enough to go by, since only our own server is at the other end. */
function isWireMessage<Game extends GameTypes>(
  message: unknown,
): message is WireMessage<Game> {
  return (
    typeof message === "object" &&
    message !== null &&
    "kind" in message &&
    typeof message.kind === "string" &&
    Object.hasOwn(MESSAGE_KINDS, message.kind)
  );
}
