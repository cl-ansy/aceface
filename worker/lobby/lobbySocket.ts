import { exports } from "cloudflare:workers";
import type { Pool } from "pg";

import { LOBBY_CLOSE_CODES, lobbySocketPath } from "../../apiContract.ts";
import { deploymentId } from "./deployment.ts";
import { placeInLobby, visitLobby } from "./lobbies.ts";
import type { Placement } from "./lobbies.ts";
import { randomCode, parseLobbyCode } from "./lobbyCodes.ts";
import { LOBBY_LIMITS, LOST_MS } from "./lobbyConfig.ts";
import { GAMES_HEADER, HAS_SEAT_HEADER } from "./lobbyObject.ts";
import { freeSeatsIn } from "./lobbyTables.ts";
import { USER_ID_HEADER } from "../playerSockets.ts";
import { openPlayerSocket } from "../socketUpgrade.ts";
import type { Opened } from "../socketUpgrade.ts";
import {
  CONFLICT,
  GONE,
  NOT_FOUND,
  SERVICE_UNAVAILABLE,
  SWITCHING_PROTOCOLS,
} from "../status.ts";

/** How many lobbies are asked to take a player before they're told to try again. */
export const MAX_OFFERS = 5;

const LOBBY_SOCKET = new URLPattern({ pathname: lobbySocketPath(":code") });

export async function handleLobby(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const code = LOBBY_SOCKET.exec(request.url)?.pathname.groups.code;
  if (
    code === undefined &&
    new URL(request.url).pathname !== lobbySocketPath(null)
  ) {
    return new Response(null, { status: NOT_FOUND });
  }
  return openPlayerSocket(request, env, ctx, (pool, userId) =>
    code === undefined
      ? openAnyLobby(request.url, pool, userId)
      : openLobby(request.url, code, pool, userId),
  );
}

/** Opens the lobby with this code and no other, or closes the socket with why not. */
async function openLobby(
  url: string,
  codeText: string,
  pool: Pool,
  userId: string,
): Promise<Opened> {
  const code = parseLobbyCode(codeText);
  const visit =
    code === null
      ? null
      : await visitLobby(pool, deploymentId(), code, userId, new Date());
  if (visit === null) {
    return refusal(LOBBY_CLOSE_CODES.closed, "No such lobby");
  }
  const opened = await askLobby(url, visit, userId);
  switch (opened) {
    case "full":
      return refusal(LOBBY_CLOSE_CODES.full, "Lobby full");
    case "closed":
      return refusal(LOBBY_CLOSE_CODES.closed, "Lobby closed");
    default:
      return opened;
  }
}

/** Only a lobby's object knows if it has room, so each that's full or closing has the player placed again. One that fails is an error for the page to try again, or a bad deploy would have each visitor open more lobbies. Whoever was sent there stays counted, so it fills up and the next players go to another. */
async function openAnyLobby(
  url: string,
  pool: Pool,
  userId: string,
): Promise<Opened> {
  const refused: Array<string> = [];
  while (refused.length < MAX_OFFERS) {
    const placement = await place(pool, userId, refused);
    const opened = await askLobby(url, placement, userId);
    if (typeof opened !== "string") {
      return opened;
    }
    refused.push(placement.code);
  }
  return {
    response: new Response(null, { status: SERVICE_UNAVAILABLE }),
    host: null,
  };
}

/** Asks a lobby's object to take the player, or says why it won't. */
async function askLobby(
  url: string,
  { code, hasSeat, games }: Placement,
  userId: string,
): Promise<Opened | "full" | "closed"> {
  const lobby = exports.LobbyObject.getByName(code);
  // None of the client's own headers go on, so it can't name a user.
  const response = await lobby.fetch(url, {
    headers: {
      upgrade: "websocket",
      [USER_ID_HEADER]: userId,
      [HAS_SEAT_HEADER]: String(hasSeat),
      ...(games === null ? null : { [GAMES_HEADER]: games.join(",") }),
    },
  });
  switch (response.status) {
    case CONFLICT:
      return "full";
    case GONE:
      return "closed";
    default:
      return { response, host: lobby };
  }
}

function refusal(closeCode: number, reason: string): Opened {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  server.close(closeCode, reason);
  return {
    response: new Response(null, {
      status: SWITCHING_PROTOCOLS,
      webSocket: client,
    }),
    host: null,
  };
}

async function place(
  pool: Pool,
  userId: string,
  refused: ReadonlyArray<string>,
): Promise<Placement> {
  for (;;) {
    const newCode = randomCode();
    const now = Date.now();
    const placement = await placeInLobby(pool, {
      ...LOBBY_LIMITS,
      deployment: deploymentId(),
      userId,
      refused,
      newCode,
      newFreeSeats: freeSeatsIn(newCode, null, new Map()),
      lostBefore: new Date(now - LOST_MS),
      now: new Date(now),
    });
    if (placement !== null) {
      return placement;
    }
  }
}
