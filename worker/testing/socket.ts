import { exports } from "cloudflare:workers";

import { ORIGIN } from "./guest.ts";
import { LOBBY_BLACKJACK } from "./testLobby.ts";

type Closed = { readonly code: number };

export type TestSocket = {
  readonly send: (message: string | ArrayBuffer) => void;
  /** The next message the test hasn't read yet. */
  readonly next: () => Promise<string>;
  readonly closed: Promise<Closed>;
  readonly close: (code?: number, reason?: string) => void;
};

export function requestSocket(
  headers: Record<string, string> = {},
  table = LOBBY_BLACKJACK,
): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/table/${table}/socket`, {
    headers: { upgrade: "websocket", origin: ORIGIN, ...headers },
  });
}

/** Pings as a page does, and waits for the answer. */
export async function ping(socket: TestSocket): Promise<void> {
  socket.send("ping");
  while ((await socket.next()) !== "pong") {
    // What was sent before it.
  }
}

/** With `allowHalfOpen` the client doesn't answer a close, and can still send after one. */
export function acceptSocket(
  { status, webSocket }: Response,
  options: { readonly allowHalfOpen?: boolean } = {},
): TestSocket {
  if (webSocket === null) {
    throw new Error(`The table answered ${status} without a socket`);
  }
  const unread: Array<string> = [];
  const waiting: Array<(message: string) => void> = [];
  webSocket.addEventListener("message", ({ data }) => {
    const message = String(data);
    const resolve = waiting.shift();
    if (resolve === undefined) {
      unread.push(message);
    } else {
      resolve(message);
    }
  });
  const closed = new Promise<Closed>((resolve) => {
    webSocket.addEventListener("close", ({ code }) => {
      resolve({ code });
    });
  });
  webSocket.accept(options);
  return {
    send: (message) => {
      webSocket.send(message);
    },
    next: () => {
      const message = unread.shift();
      return message === undefined
        ? new Promise((resolve) => {
            waiting.push(resolve);
          })
        : Promise.resolve(message);
    },
    closed,
    close: (code, reason) => {
      webSocket.close(code, reason);
    },
  };
}
