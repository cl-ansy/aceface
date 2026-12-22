import { DurableObject } from "cloudflare:workers";
import { z } from "zod";

import { openHostedTable } from "./hostedTable.ts";
import type { HostedTable, SeatMarkerResult } from "./hostedTable.ts";
import { SWITCHING_PROTOCOLS } from "./status.ts";
import { findTable } from "./tables.ts";
import { storedName } from "./tableStorage.ts";

/** Set by the Worker alone, from the session. Without it the socket is a spectator's. */
export const USER_ID_HEADER = "x-user-id";

export const MAX_MESSAGE_BYTES = 4096;
export const MAX_MESSAGES_PER_WINDOW = 20;
export const RATE_WINDOW_MS = 10_000;

const POLICY_VIOLATION = 1008;
const MESSAGE_TOO_BIG = 1009;

type RateWindow = { readonly startedAt: number; readonly messages: number };

/** What a socket keeps through hibernation. */
const attachmentSchema = z.object({ userId: z.string().nullable() });

type SocketAttachment = Readonly<z.infer<typeof attachmentSchema>>;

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
    const { 0: client, 1: server } = new WebSocketPair();
    const attachment: SocketAttachment = {
      userId: request.headers.get(USER_ID_HEADER),
    };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);
    server.send(this.#table.snapshot(attachment.userId));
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
    await this.#table.receive(userOf(socket), message, (reply) => {
      send(socket, reply);
    });
  }

  /** Lends to a player at their seat, for the wallet's marker route. */
  takeMarker(userId: string, key: string): Promise<SeatMarkerResult> {
    return this.#table.takeMarker(userId, key);
  }

  alarm(): Promise<void> {
    return this.#table.alarm();
  }

  #broadcast(messageFor: (userId: string | null) => string): void {
    for (const socket of this.ctx.getWebSockets()) {
      send(socket, messageFor(userOf(socket)));
    }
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

function userOf(socket: WebSocket): string | null {
  return attachmentSchema.parse(socket.deserializeAttachment()).userId;
}

/** A socket can close before its message goes out, and it gets a snapshot when it's back. */
function send(socket: WebSocket, message: string): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(message);
  }
}

function byteLength(message: string | ArrayBuffer): number {
  return typeof message === "string"
    ? new TextEncoder().encode(message).byteLength
    : message.byteLength;
}
