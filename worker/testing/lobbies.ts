import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { vi } from "vitest";
import { z } from "zod";

import { lobbyMessageSchema, lobbySocketPath } from "../../apiContract.ts";
import type { LobbyView } from "../../apiContract.ts";
import { ORIGIN } from "./guest.ts";
import { deploymentId } from "../lobby/deployment.ts";
import { HAS_SEAT_HEADER, LobbyObject } from "../lobby/lobbyObject.ts";
import { playerSocketSchema, USER_ID_HEADER } from "../playerSockets.ts";
import { withClient } from "../postgres.ts";
import { acceptSocket } from "./socket.ts";
import type { TestSocket } from "./socket.ts";

export type LobbyVisitor = {
  /** Where they were placed, by their first message. */
  readonly code: string;
  readonly socket: TestSocket;
  /** Everything the socket has received so far, as sent. */
  readonly received: ReadonlyArray<string>;
  /** Reads on to the next message like this. */
  readonly until: (
    isWanted: (view: LobbyView) => boolean,
  ) => Promise<LobbyView>;
};

export function lobbyNamed(code: string) {
  return exports.LobbyObject.getByName(code);
}

export function requestLobby(
  headers: Record<string, string> = {},
  code: string | null = null,
): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}${lobbySocketPath(code)}`, {
    headers: { upgrade: "websocket", origin: ORIGIN, ...headers },
  });
}

/** Opens a lobby as a page does, and reads its first message. */
export async function joinLobby(
  cookie: string,
  code: string | null = null,
): Promise<LobbyVisitor> {
  return visitorOf(await requestLobby({ cookie }, code));
}

/** Goes straight to the lobby, past the session check and the placing, as whoever the Worker says. */
export function requestAs(
  userId: string,
  code: string,
  hasSeat = false,
): Promise<Response> {
  return lobbyNamed(code).fetch(`${ORIGIN}${lobbySocketPath(code)}`, {
    headers: {
      upgrade: "websocket",
      [USER_ID_HEADER]: userId,
      [HAS_SEAT_HEADER]: String(hasSeat),
    },
  });
}

export async function visitorOf(
  response: Response,
  options?: { readonly allowHalfOpen: boolean },
): Promise<LobbyVisitor> {
  const socket = acceptSocket(response, options);
  const received: Array<string> = [];

  async function next(): Promise<LobbyView> {
    const text = await socket.next();
    received.push(text);
    return lobbyMessageSchema.parse(JSON.parse(text));
  }

  async function until(
    isWanted: (view: LobbyView) => boolean,
  ): Promise<LobbyView> {
    const view = await next();
    return isWanted(view) ? view : until(isWanted);
  }

  const { code } = await next();
  return { code, socket, received, until };
}

/** Everyone with an open socket in the lobby, by its object. */
export function peopleIn(code: string): Promise<ReadonlyArray<string>> {
  return runInDurableObject(lobbyNamed(code), (_, state) => [
    ...new Set(
      state
        .getWebSockets()
        .filter(({ readyState }) => readyState === WebSocket.OPEN)
        .map(
          (socket) =>
            playerSocketSchema.parse(socket.deserializeAttachment()).userId,
        ),
    ),
  ]);
}

/** Keeps lobbies from hearing about their tables. They'd read names from Postgres with the query a table has for them, which a test can be watching or holding. `vi.restoreAllMocks` ends it. */
export function muteTables(): void {
  vi.spyOn(LobbyObject.prototype, "tableChanged").mockReturnValue();
}

export function runLobbyAlarm(code: string): Promise<boolean> {
  return runDurableObjectAlarm(lobbyNamed(code));
}

const lobbyRowSchema = z.object({
  code: z.string(),
  people: z.number(),
  freeSeats: z.number(),
});

/** This deployment's lobbies, as Postgres has them. */
export async function lobbyRows(): Promise<
  ReadonlyArray<z.infer<typeof lobbyRowSchema>>
> {
  const { rows } = await withClient((client) =>
    client.query(
      `SELECT code, people, free_seats AS "freeSeats" FROM lobbies
       WHERE deployment = $1 ORDER BY opened_at, code`,
      [deploymentId()],
    ),
  );
  return z.array(lobbyRowSchema).parse(rows);
}
