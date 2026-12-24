import type { HostCloseCodes, HostNotice } from "@aceface/engine";
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

import { openHostedTable } from "./hostedTable.ts";
import type { HostedTable, SeatMarkerResult } from "./hostedTable.ts";
import type { LedgerSitting } from "../money.ts";
import { SWITCHING_PROTOCOLS, TOO_MANY_REQUESTS } from "../status.ts";
import { findTable } from "./tables.ts";
import { storedName } from "./tableStorage.ts";

/** Set by the Worker alone, from the session. */
export const USER_ID_HEADER = "x-user-id";

export const MAX_SOCKETS_PER_PLAYER = 3;
/** Counts a player's closing sockets too, which stay attached until their client answers or its connection is found dead. */
export const MAX_ATTACHED_PER_PLAYER = 10;
/** Counts players with no seat, however many sockets each has. */
export const MAX_VIEWERS = 100;

export const MAX_MESSAGE_BYTES = 4096;
export const MAX_MESSAGES_PER_WINDOW = 20;
export const RATE_WINDOW_MS = 10_000;

const POLICY_VIOLATION = 1008;
const MESSAGE_TOO_BIG = 1009;
const INTERNAL_ERROR = 1011;
/** Codes a close can be reported with but never sent with. */
const REPORTED_CODES: ReadonlySet<number> = new Set([1004, 1005, 1006, 1015]);
/** The table has all the viewers it takes. */
export const TABLE_FULL: HostCloseCodes["tableFull"] = 4001;
/** The player opened another socket, and this was their oldest. A client that reconnects on it closes another of its own. */
export const SOCKET_REPLACED: HostCloseCodes["socketReplaced"] = 4002;

const TABLE_FULL_NOTICE: HostNotice = { kind: "tableFull" };

type RateWindow = { readonly startedAt: number; readonly messages: number };

/** What a socket keeps through hibernation. */
const attachmentSchema = z.object({
  userId: z.string(),
  /** Goes up with each socket the table opens, so a player's oldest has the lowest. */
  order: z.number(),
  /** Set as the table closes it. A client that doesn't answer the close can go on sending. */
  isClosed: z.boolean(),
  /** The table's seq when the player last sat down or left with this socket open. What it sent from an older view is late. */
  movedSeq: z.number(),
});

type SocketAttachment = Readonly<z.infer<typeof attachmentSchema>>;

type AttachedSocket = SocketAttachment & { readonly socket: WebSocket };

/** One table: its sockets, and the game played over them. */
export class TableObject extends DurableObject<Env> {
  readonly #name: string;
  /** Null once the table is deleted, until something calls again. */
  #table: HostedTable | null = null;
  /** By user id, oldest window first. In memory, so waking from hibernation starts each player's count again. */
  readonly #rateWindows = new Map<string, RateWindow>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const name = storedName(ctx.storage.sql) ?? ctx.id.name;
    if (name === undefined) {
      throw new Error("A table's object needs a name");
    }
    this.#name = name;
    this.#hosted();
    // Answered without waking the object.
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
  }

  /** The table, started again if it was deleted while this instance lived. */
  #hosted(): HostedTable {
    if (this.#table !== null) {
      return this.#table;
    }
    const config = findTable(this.#name);
    if (config === null) {
      throw new Error(`No table is named ${this.#name}`);
    }
    const table = openHostedTable(
      {
        name: this.#name,
        storage: this.ctx.storage,
        db: this.env.DB,
        broadcast: (messageFor) => {
          this.#broadcast(messageFor);
        },
        isConnected: (userId) => this.#openSocketsOf(userId).length > 0,
        hasSockets: () => this.ctx.getWebSockets().some(isOpen),
        send: (userId, message) => {
          for (const socket of this.#openSocketsOf(userId)) {
            socket.send(message);
          }
        },
        markMoved: (userIds, seq) => {
          this.#markMoved(userIds, seq);
        },
        deleteStorage: () => {
          this.#table = null;
          return this.ctx.storage.deleteAll();
        },
      },
      config,
    );
    this.#table = table;
    void this.ctx.blockConcurrencyWhile(() => table.restoreAlarm());
    return table;
  }

  fetch(request: Request): Response {
    const userId = request.headers.get(USER_ID_HEADER);
    if (userId === null) {
      throw new Error("A table's socket needs a user");
    }
    const attached = this.#attachedSockets();
    const own = attached.filter((socket) => socket.userId === userId);
    if (own.length >= MAX_ATTACHED_PER_PLAYER) {
      return new Response(null, { status: TOO_MANY_REQUESTS });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    const open = attached.filter(({ socket }) => isOpen(socket));
    const attachment: SocketAttachment = {
      userId,
      order: Math.max(0, ...open.map(({ order }) => order)) + 1,
      isClosed: false,
      movedSeq: 0,
    };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);
    if (this.#isFullFor(userId, open)) {
      // A page can't read a refused upgrade's status, but it can read a close code.
      // That comes late, as the client had no time to send anything first.
      // https://github.com/cloudflare/workerd/issues/7566
      server.send(JSON.stringify(TABLE_FULL_NOTICE));
      closeSocket(server, TABLE_FULL, "Table full");
    } else {
      closeOldest(own.filter(({ socket }) => isOpen(socket)));
      server.send(this.#hosted().snapshot(userId));
      void this.#hosted().reportWallet(userId);
      void this.#hosted().reportNames();
    }
    this.#hosted().socketsChanged();
    return new Response(null, {
      status: SWITCHING_PROTOCOLS,
      webSocket: client,
    });
  }

  async webSocketMessage(
    socket: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    // Not its readyState, which is also closing for what a player sent right before they closed it.
    const { userId, isClosed } = attachmentOf(socket);
    if (isClosed) {
      return;
    }
    if (isTooBig(message)) {
      closeSocket(socket, MESSAGE_TOO_BIG, "Message too big");
      return;
    }
    if (this.#countMessage(userId) > MAX_MESSAGES_PER_WINDOW) {
      closeSocket(socket, POLICY_VIOLATION, "Too many messages");
      return;
    }
    await this.#hosted().receive(
      {
        userId,
        reply: (text) => {
          // It can have closed while D1 answered.
          if (isOpen(socket)) {
            socket.send(text);
          }
        },
        movedSeq: () => attachmentOf(socket).movedSeq,
      },
      message,
    );
  }

  /** Answers a client's close. Without it the client waits ten seconds and sees 1006. */
  webSocketClose(socket: WebSocket, code: number, reason: string): void {
    if (REPORTED_CODES.has(code)) {
      socket.close();
    } else {
      socket.close(code, reason);
    }
    this.#hosted().socketsChanged();
  }

  /** Lends to a player at their seat, for the wallet's marker route. */
  takeMarker(sitting: LedgerSitting, key: string): Promise<SeatMarkerResult> {
    return this.#hosted().takeMarker(sitting, key);
  }

  /** How many are seated, for the lobby. */
  seatsTaken(): number {
    return this.#hosted().seatsTaken();
  }

  /** Tells the player's sockets what's in their wallet, after a wallet route changed it. */
  reportWallet(userId: string): Promise<void> {
    return this.#hosted().reportWallet(userId);
  }

  /** Tells every socket who's seated, after one of them may have picked a username. */
  reportNames(): Promise<void> {
    return this.#hosted().reportNames();
  }

  /** Closes a player's sockets, which were let in on a session that may be gone. A page that still has one connects again. */
  recheckSessions(userId: string): void {
    for (const socket of this.#openSocketsOf(userId)) {
      closeSocket(socket, POLICY_VIOLATION, "Session changed");
    }
  }

  alarm(): void {
    this.#hosted().alarm();
  }

  /** Closes a socket whose message fails, so the rest still get theirs and its page connects again for a snapshot. */
  #broadcast(messageFor: (userId: string) => string): void {
    for (const { socket, userId } of this.#attachedSockets()) {
      if (!isOpen(socket)) {
        continue;
      }
      try {
        socket.send(messageFor(userId));
      } catch (error) {
        console.error(
          JSON.stringify({
            log: "updateUnsent",
            table: this.#name,
            user: userId,
            error: error instanceof Error ? error.stack : String(error),
          }),
        );
        closeSocket(socket, INTERNAL_ERROR, "Update failed");
      }
    }
  }

  #openSocketsOf(userId: string): ReadonlyArray<WebSocket> {
    return this.#attachedSockets()
      .filter((attached) => attached.userId === userId)
      .map(({ socket }) => socket)
      .filter(isOpen);
  }

  /** The closing ones too, since what a player sent right before closing one can still arrive. */
  #markMoved(userIds: ReadonlySet<string>, movedSeq: number): void {
    for (const { socket, userId } of this.#attachedSockets()) {
      if (userIds.has(userId)) {
        socket.serializeAttachment({ ...attachmentOf(socket), movedSeq });
      }
    }
  }

  /** Every socket the object has, the closing ones included. */
  #attachedSockets(): ReadonlyArray<AttachedSocket> {
    return this.ctx
      .getWebSockets()
      .map((socket) => ({ socket, ...attachmentOf(socket) }));
  }

  /** Whether there's no room for this viewer. A player, or a viewer who's here already, always gets in. */
  #isFullFor(userId: string, open: ReadonlyArray<AttachedSocket>): boolean {
    const viewers = new Set<string>();
    for (const socket of open) {
      if (!this.#hosted().isPlaying(socket.userId)) {
        viewers.add(socket.userId);
      }
    }
    return (
      !this.#hosted().isPlaying(userId) &&
      !viewers.has(userId) &&
      viewers.size >= MAX_VIEWERS
    );
  }

  /** The player's messages in their current window, this one included. */
  #countMessage(userId: string): number {
    const now = Date.now();
    for (const [id, { startedAt }] of this.#rateWindows) {
      if (now - startedAt < RATE_WINDOW_MS) {
        break;
      }
      this.#rateWindows.delete(id);
    }
    const { startedAt, messages } = this.#rateWindows.get(userId) ?? {
      startedAt: now,
      messages: 0,
    };
    this.#rateWindows.set(userId, { startedAt, messages: messages + 1 });
    return messages + 1;
  }
}

function attachmentOf(socket: WebSocket): SocketAttachment {
  return attachmentSchema.parse(socket.deserializeAttachment());
}

function closeSocket(socket: WebSocket, code: number, reason: string): void {
  socket.serializeAttachment({ ...attachmentOf(socket), isClosed: true });
  socket.close(code, reason);
}

function isOpen(socket: WebSocket): boolean {
  return socket.readyState === WebSocket.OPEN;
}

/** Makes room for a player's new socket. The oldest goes, since a dropped phone can leave a dead one behind. */
function closeOldest(sockets: ReadonlyArray<AttachedSocket>): void {
  const extra = Math.max(0, sockets.length + 1 - MAX_SOCKETS_PER_PLAYER);
  const oldestFirst = sockets.toSorted((one, other) => one.order - other.order);
  for (const { socket } of oldestFirst.slice(0, extra)) {
    closeSocket(socket, SOCKET_REPLACED, "Replaced by a newer socket");
  }
}

function isTooBig(message: string | ArrayBuffer): boolean {
  if (typeof message !== "string") {
    return message.byteLength > MAX_MESSAGE_BYTES;
  }
  // Never fewer bytes than characters, so a huge one is refused without encoding it.
  return (
    message.length > MAX_MESSAGE_BYTES ||
    new TextEncoder().encode(message).byteLength > MAX_MESSAGE_BYTES
  );
}
