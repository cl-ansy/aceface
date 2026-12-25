import { vi } from "vitest";

/** A WebSocket the test plays the server of. */
export class FakeSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static opened: Array<FakeSocket> = [];

  readyState = FakeSocket.CONNECTING;
  readonly sent: Array<string> = [];

  constructor(readonly url: string) {
    super();
    FakeSocket.opened.push(this);
  }

  /** As a page's does, it throws only while connecting: one that's closing drops the message. */
  send(message: string): void {
    if (this.readyState === FakeSocket.CONNECTING) {
      throw new DOMException(
        "The socket is still connecting",
        "InvalidStateError",
      );
    }
    this.sent.push(message);
  }

  /** As a page closes one: the close event waits for the server, which may never answer. */
  close(): void {
    this.readyState = FakeSocket.CLOSING;
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }

  receive(message: unknown): void {
    const data =
      typeof message === "string" ? message : JSON.stringify(message);
    this.dispatchEvent(new MessageEvent("message", { data }));
  }

  closeWith(code: number): void {
    this.readyState = FakeSocket.CLOSED;
    this.dispatchEvent(Object.assign(new Event("close"), { code }));
  }
}

export function stubWebSocket(): void {
  FakeSocket.opened = [];
  vi.stubGlobal("WebSocket", FakeSocket);
}

export function latestSocket(): FakeSocket {
  const socket = FakeSocket.opened.at(-1);
  if (socket === undefined) {
    throw new Error("No socket was opened");
  }
  return socket;
}
