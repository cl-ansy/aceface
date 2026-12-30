import { z } from "zod";

/** Set by the Worker alone, from the session. */
export const USER_ID_HEADER = "x-user-id";

export const MAX_SOCKETS_PER_PLAYER = 3;
/** Counts a player's closing sockets too, which stay attached until their client answers or its connection is found dead. */
export const MAX_ATTACHED_PER_PLAYER = 10;
/** How long a page can go without a ping before its socket is taken for dead. Long enough for a hidden tab, whose timers can run as rarely as once a minute. */
export const SILENT_MS = 2 * 60 * 1000;

export const POLICY_VIOLATION = 1008;
export const INTERNAL_ERROR = 1011;
/** Codes a close can be reported with but never sent with. */
const REPORTED_CODES: ReadonlySet<number> = new Set([1004, 1005, 1006, 1015]);

/** What every object's socket keeps through hibernation. */
export const playerSocketSchema = z.object({
  userId: z.string(),
  /** Goes up with each socket the object opens, so a player's oldest has the lowest. */
  order: z.number(),
  /** Set as the object closes it. A client that doesn't answer the close can go on sending. */
  isClosed: z.boolean(),
});

/** An object can keep more with its sockets than the fields above. */
const attachmentSchema = z.looseObject({});

export function closeSocket(
  socket: WebSocket,
  code: number,
  reason: string,
): void {
  const attachment = attachmentSchema.parse(socket.deserializeAttachment());
  socket.serializeAttachment({ ...attachment, isClosed: true });
  socket.close(code, reason);
}

/** Answers a client's close. Without it the client waits ten seconds and sees 1006. */
export function answerClose(
  socket: WebSocket,
  code: number,
  reason: string,
): void {
  if (REPORTED_CODES.has(code)) {
    socket.close();
  } else {
    socket.close(code, reason);
  }
}

export function isOpen(socket: WebSocket): boolean {
  return socket.readyState === WebSocket.OPEN;
}

/** Closes every socket that has stopped pinging. A page that was only asleep connects again. */
export function closeSilent(
  ctx: DurableObjectState,
  sockets: ReadonlyArray<{
    readonly socket: WebSocket;
    readonly openedAt: number;
  }>,
): void {
  const silentBefore = Date.now() - SILENT_MS;
  for (const { socket, openedAt } of sockets) {
    const pingedAt = ctx.getWebSocketAutoResponseTimestamp(socket);
    const heardAt = pingedAt?.getTime() ?? openedAt;
    if (isOpen(socket) && heardAt < silentBefore) {
      closeSocket(socket, POLICY_VIOLATION, "No pings");
    }
  }
}

/** Makes room for a player's new socket. The oldest goes, since a dropped phone can leave a dead one behind. */
export function closeOldest(
  sockets: ReadonlyArray<{
    readonly socket: WebSocket;
    readonly order: number;
  }>,
  code: number,
): void {
  const extra = Math.max(0, sockets.length + 1 - MAX_SOCKETS_PER_PLAYER);
  const oldestFirst = sockets.toSorted((one, other) => one.order - other.order);
  for (const { socket } of oldestFirst.slice(0, extra)) {
    closeSocket(socket, code, "Replaced by a newer socket");
  }
}
