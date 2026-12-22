import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

import { openHostedTable } from "./hostedTable.ts";
import type { HostedTable, SeatMarkerResult } from "./hostedTable.ts";
import { SWITCHING_PROTOCOLS } from "./status.ts";
import { findTable } from "./tables.ts";
import { storedName } from "./tableStorage.ts";

/** Set by the Worker alone, from the session. */
export const USER_ID_HEADER = "x-user-id";

export const MAX_SOCKETS_PER_PLAYER = 3;
/** Counts players with no seat, however many sockets each has. */
export const MAX_VIEWERS = 100;

export const MAX_MESSAGE_BYTES = 4096;
export const MAX_MESSAGES_PER_WINDOW = 20;
export const RATE_WINDOW_MS = 10_000;

const POLICY_VIOLATION = 1008;
const MESSAGE_TOO_BIG = 1009;
/** The table has all the viewers it takes. */
export const TABLE_FULL = 4001;
/** The player opened another socket, and this was their oldest. A client that reconnects on it closes another of its own. */
export const SOCKET_REPLACED = 4002;

type RateWindow = { readonly startedAt: number; readonly messages: number };

/** What a socket keeps through hibernation. */
const attachmentSchema = z.object({
  userId: z.string(),
  /** Goes up with each socket the table opens, so a player's oldest has the lowest. */
  order: z.number(),
});

type SocketAttachment = Readonly<z.infer<typeof attachmentSchema>>;

type OpenSocket = SocketAttachment & { readonly socket: WebSocket };

/** One table: its sockets, and the game played over them. */
export class TableObject extends DurableObject<Env> {
  readonly #table: HostedTable;
  /** In memory, so waking from hibernation starts each socket's count again. */
  readonly #rateWindows = new WeakMap<WebSocket, RateWindow>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const name = storedName(ctx.storage.sql) ?? ctx.id.name ?? null;
    const config = name === null ? null : findTable(name);
    if (name === null || config === null) {
      throw new Error(`No table is named ${name}`);
    }
    this.#table = openHostedTable(
      {
        name,
        storage: ctx.storage,
        db: env.DB,
        broadcast: (messageFor) => {
          this.#broadcast(messageFor);
        },
      },
      config,
    );
    // Answered without waking the object.
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );
  }

  fetch(request: Request): Response {
    const userId = request.headers.get(USER_ID_HEADER);
    if (userId === null) {
      throw new Error("A table's socket needs a user");
    }
    const { 0: client, 1: server } = new WebSocketPair();
    const open = this.#openSockets();
    if (this.#isFullFor(userId, open)) {
      // A page can't read a refused upgrade's status, but it can read a close code.
      server.accept();
      server.close(TABLE_FULL, "Table full");
    } else {
      closeOldest(open.filter((socket) => socket.userId === userId));
      const attachment: SocketAttachment = {
        userId,
        order: Math.max(0, ...open.map(({ order }) => order)) + 1,
      };
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment(attachment);
      server.send(this.#table.snapshot(userId));
    }
    return new Response(null, {
      status: SWITCHING_PROTOCOLS,
      webSocket: client,
    });
  }

  async webSocketMessage(
    socket: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    if (byteLength(message) > MAX_MESSAGE_BYTES) {
      socket.close(MESSAGE_TOO_BIG, "Message too big");
      return;
    }
    if (this.#countMessage(socket) > MAX_MESSAGES_PER_WINDOW) {
      socket.close(POLICY_VIOLATION, "Too many messages");
      return;
    }
    await this.#table.receive(attachmentOf(socket).userId, message, (reply) => {
      // It can have closed while D1 answered.
      if (isOpen(socket)) {
        socket.send(reply);
      }
    });
  }

  /** Lends to a player at their seat, for the wallet's marker route. */
  takeMarker(userId: string, key: string): Promise<SeatMarkerResult> {
    return this.#table.takeMarker(userId, key);
  }

  alarm(): Promise<void> {
    return this.#table.alarm();
  }

  #broadcast(messageFor: (userId: string) => string): void {
    for (const { socket, userId } of this.#openSockets()) {
      socket.send(messageFor(userId));
    }
  }

  /** `getWebSockets` still lists a closing one until its client answers. */
  #openSockets(): ReadonlyArray<OpenSocket> {
    return this.ctx
      .getWebSockets()
      .filter(isOpen)
      .map((socket) => ({ socket, ...attachmentOf(socket) }));
  }

  /** Whether there's no room for this viewer. A player, or a viewer who's here already, always gets in. */
  #isFullFor(userId: string, open: ReadonlyArray<OpenSocket>): boolean {
    const viewers = new Set<string>();
    for (const socket of open) {
      if (!this.#table.isPlaying(socket.userId)) {
        viewers.add(socket.userId);
      }
    }
    return (
      !this.#table.isPlaying(userId) &&
      !viewers.has(userId) &&
      viewers.size >= MAX_VIEWERS
    );
  }

  /** The socket's messages in its current window, this one included. */
  #countMessage(socket: WebSocket): number {
    const now = Date.now();
    const current = this.#rateWindows.get(socket);
    const next =
      current === undefined || now - current.startedAt >= RATE_WINDOW_MS
        ? { startedAt: now, messages: 1 }
        : { ...current, messages: current.messages + 1 };
    this.#rateWindows.set(socket, next);
    return next.messages;
  }
}

function attachmentOf(socket: WebSocket): SocketAttachment {
  return attachmentSchema.parse(socket.deserializeAttachment());
}

function isOpen(socket: WebSocket): boolean {
  return socket.readyState === WebSocket.OPEN;
}

/** Makes room for a player's new socket. The oldest goes, since a dropped phone can leave a dead one behind. */
function closeOldest(sockets: ReadonlyArray<OpenSocket>): void {
  const extra = Math.max(0, sockets.length + 1 - MAX_SOCKETS_PER_PLAYER);
  const oldestFirst = sockets.toSorted((one, other) => one.order - other.order);
  for (const { socket } of oldestFirst.slice(0, extra)) {
    socket.close(SOCKET_REPLACED, "Replaced by a newer socket");
  }
}

function byteLength(message: string | ArrayBuffer): number {
  return typeof message === "string"
    ? new TextEncoder().encode(message).byteLength
    : message.byteLength;
}
