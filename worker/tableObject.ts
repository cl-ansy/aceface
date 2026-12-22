import { DurableObject } from "cloudflare:workers";

import { openHostedTable } from "./hostedTable.ts";
import type { HostedTable } from "./hostedTable.ts";
import { SWITCHING_PROTOCOLS } from "./status.ts";
import { findTable } from "./tables.ts";

/** Set by the Worker alone, from the session. Without it the socket is a spectator's. */
export const USER_ID_HEADER = "x-user-id";

export const MAX_MESSAGE_BYTES = 4096;
export const MAX_MESSAGES_PER_WINDOW = 20;
const RATE_WINDOW_MS = 10_000;

const POLICY_VIOLATION = 1008;
const MESSAGE_TOO_BIG = 1009;

type RateWindow = { readonly startedAt: number; readonly messages: number };

/** What a socket keeps through hibernation. */
export type SocketAttachment = { readonly userId: string | null };

/** One table: its sockets, and the game played over them. */
export class TableObject extends DurableObject<Env> {
  readonly #table: HostedTable;
  /** In memory, so waking from hibernation starts each socket's count again. */
  readonly #rateWindows = new WeakMap<WebSocket, RateWindow>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const { name } = ctx.id;
    const config = name === undefined ? null : findTable(name);
    if (name === undefined || config === null) {
      throw new Error(`No table is named ${name}`);
    }
    this.#table = openHostedTable(ctx.storage, name, config);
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
    server.send(this.#table.snapshot());
    return new Response(null, {
      status: SWITCHING_PROTOCOLS,
      webSocket: client,
    });
  }

  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    if (byteLength(message) > MAX_MESSAGE_BYTES) {
      socket.close(MESSAGE_TOO_BIG, "Message too big");
      return;
    }
    if (this.#countMessage(socket) > MAX_MESSAGES_PER_WINDOW) {
      socket.close(POLICY_VIOLATION, "Too many messages");
      return;
    }
    this.#table.receive(message);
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

function byteLength(message: string | ArrayBuffer): number {
  return typeof message === "string"
    ? new TextEncoder().encode(message).byteLength
    : message.byteLength;
}
