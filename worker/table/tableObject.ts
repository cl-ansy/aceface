import type { HostCloseCodes, HostNotice } from "@aceface/engine";
import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

import type { HostedTable, SeatMarkerResult } from "./hostedTable.ts";
import type { TableReport, TableStanding } from "../../apiContract.ts";
import type { LedgerTableSession } from "../money.ts";
import {
  answerClose,
  closeOldest,
  closeSilent,
  closeSocket,
  INTERNAL_ERROR,
  isOpen,
  MAX_ATTACHED_PER_PLAYER,
  playerSocketSchema,
  POLICY_VIOLATION,
  USER_ID_HEADER,
} from "../playerSockets.ts";
import { SWITCHING_PROTOCOLS, TOO_MANY_REQUESTS } from "../status.ts";
import { findTable } from "./tables.ts";
import { storedName } from "./tableStorage.ts";

/** Counts players with no seat, however many sockets each has. */
export const MAX_VIEWERS = 100;

export const MAX_MESSAGE_BYTES = 4096;
export const MAX_MESSAGES_PER_WINDOW = 20;
export const RATE_WINDOW_MS = 10_000;

const MESSAGE_TOO_BIG = 1009;
/** The table has all the viewers it takes. */
export const TABLE_FULL: HostCloseCodes["tableFull"] = 4001;
/** The player opened another socket, and this was their oldest. A client that reconnects on it closes another of its own. */
export const SOCKET_REPLACED: HostCloseCodes["socketReplaced"] = 4002;

const TABLE_FULL_NOTICE: HostNotice = { kind: "tableFull" };

type RateWindow = { readonly startedAt: number; readonly messages: number };

/** What a socket keeps through hibernation. */
const attachmentSchema = playerSocketSchema.extend({
  /** The table's seq when the player last sat down or left with this socket open. What it sent from an older view is late. */
  movedSeq: z.number(),
  /** 0 for a socket from before this was kept. */
  openedAt: z.number().default(0),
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
    const table = config.open({
      name: this.#name,
      storage: this.ctx.storage,
      broadcast: (messageFor) => {
        this.#broadcast(messageFor);
      },
      isConnected: (userId) => this.#openSocketsOf(userId).length > 0,
      hasSockets: () => this.ctx.getWebSockets().some(isOpen),
      send: (userId, message) => {
        for (const socket of this.#openSocketsOf(userId)) {
          this.#sendTo(socket, userId, () => message);
        }
      },
      markMoved: (userIds, seq) => {
        this.#markMoved(userIds, seq);
      },
      disconnect: () => {
        for (const { socket } of this.#attachedSockets()) {
          if (isOpen(socket)) {
            closeSocket(socket, POLICY_VIOLATION, "Table closed");
          }
        }
      },
      deleteStorage: () => {
        this.#table = null;
        return this.ctx.storage.deleteAll();
      },
    });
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
    closeSilent(this.ctx, attached);
    const { 0: client, 1: server } = new WebSocketPair();
    const open = attached.filter(({ socket }) => isOpen(socket));
    const attachment: SocketAttachment = {
      userId,
      order: Math.max(0, ...open.map(({ order }) => order)) + 1,
      isClosed: false,
      movedSeq: 0,
      openedAt: Date.now(),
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
      closeOldest(
        own.filter(({ socket }) => isOpen(socket)),
        SOCKET_REPLACED,
      );
      server.send(this.#hosted().snapshot(userId));
      this.#hosted().greet(userId);
      void this.#hosted().tellLobby();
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
          // It can have closed while Postgres answered.
          if (isOpen(socket)) {
            socket.send(text);
          }
        },
        movedSeq: () => attachmentOf(socket).movedSeq,
      },
      message,
    );
  }

  webSocketClose(socket: WebSocket, code: number, reason: string): void {
    answerClose(socket, code, reason);
    this.#hosted().socketsChanged();
  }

  /** Lends to a player at their seat, for the wallet's marker route. */
  takeMarker(
    tableSession: LedgerTableSession,
    key: string,
  ): Promise<SeatMarkerResult> {
    return this.#hosted().takeMarker(tableSession, key);
  }

  /** Tells its lobby how it is again, in case the last time went missing. */
  tellLobby(): Promise<void> {
    return this.#hosted().tellLobbyAgain();
  }

  /** Whether its lobby has to stay open for it. */
  isInUse(): boolean {
    closeSilent(this.ctx, this.#attachedSockets());
    this.#hosted().socketsChanged();
    return this.#hosted().isInUse();
  }

  /** How it is, for the admin page. */
  report(): TableReport {
    closeSilent(this.ctx, this.#attachedSockets());
    this.#hosted().socketsChanged();
    const open = this.#attachedSockets().filter(({ socket }) => isOpen(socket));
    return { ...this.#hosted().report(), viewers: this.#viewers(open).size };
  }

  /** Pauses it, opens it again or starts closing it. */
  setStanding(standing: Exclude<TableStanding, "closed">): void {
    this.#hosted().setStanding(standing);
  }

  /** Has the player leave their seats, and closes their sockets with this code. The leave goes out first, or a page that connects again takes the seat for lost by not betting. */
  removePlayer(userId: string, closeCode: number): void {
    this.#hosted().unseat(userId);
    for (const socket of this.#openSocketsOf(userId)) {
      closeSocket(socket, closeCode, "Removed");
    }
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
    closeSilent(this.ctx, this.#attachedSockets());
    this.#hosted().alarm();
  }

  #broadcast(messageFor: (userId: string) => string): void {
    for (const { socket, userId } of this.#attachedSockets()) {
      if (isOpen(socket)) {
        this.#sendTo(socket, userId, messageFor);
      }
    }
  }

  /** Closes a socket whose message fails, so the rest still get theirs and its page connects again for a snapshot. */
  #sendTo(
    socket: WebSocket,
    userId: string,
    messageFor: (userId: string) => string,
  ): void {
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

  /** Whether there's no room for this player. One who's playing always gets in, and so does a viewer who's here already, but for a permanent table's or a closing one's. */
  #isFullFor(userId: string, open: ReadonlyArray<AttachedSocket>): boolean {
    if (this.#hosted().isClosedTo(userId)) {
      return true;
    }
    const viewers = this.#viewers(open);
    return (
      !this.#hosted().isPlaying(userId) &&
      !viewers.has(userId) &&
      viewers.size >= MAX_VIEWERS
    );
  }

  #viewers(open: ReadonlyArray<AttachedSocket>): ReadonlySet<string> {
    const viewers = new Set<string>();
    for (const { userId } of open) {
      if (!this.#hosted().isPlaying(userId)) {
        viewers.add(userId);
      }
    }
    return viewers;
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
