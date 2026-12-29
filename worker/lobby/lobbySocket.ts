import { exports } from "cloudflare:workers";
import type { Pool } from "pg";

import { lobbySocketPath } from "../../apiContract.ts";
import { deploymentId } from "./deployment.ts";
import { placeInLobby } from "./lobbies.ts";
import type { Placement } from "./lobbies.ts";
import { randomCode, parseLobbyCode } from "./lobbyCodes.ts";
import { LOBBY_LIMITS } from "./lobbyConfig.ts";
import { HAS_SEAT_HEADER } from "./lobbyObject.ts";
import type { LobbyObject } from "./lobbyObject.ts";
import { freeSeatsIn } from "./lobbyTables.ts";
import { USER_ID_HEADER } from "../playerSockets.ts";
import { openPlayerSocket } from "../socketUpgrade.ts";
import type { Opened } from "../socketUpgrade.ts";
import { CONFLICT, NOT_FOUND, SERVICE_UNAVAILABLE } from "../status.ts";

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
  // One no lobby can have is like one whose lobby has closed.
  const wanted = parseLobbyCode(code ?? "");
  return openPlayerSocket(request, env, ctx, (pool, userId) =>
    openLobby(request.url, wanted, pool, userId),
  );
}

/** Only a lobby's object knows if it has room, so each that refuses has the player placed again. */
async function openLobby(
  url: string,
  wanted: string | null,
  pool: Pool,
  userId: string,
): Promise<Opened> {
  const refused: Array<string> = [];
  while (refused.length < MAX_OFFERS) {
    const { code, hasSeat } = await place(pool, userId, wanted, refused);
    const lobby = exports.LobbyObject.getByName(code);
    const response = await offer(lobby, url, userId, hasSeat);
    if (response !== null) {
      return { response, host: lobby };
    }
    refused.push(code);
  }
  return {
    response: new Response(null, { status: SERVICE_UNAVAILABLE }),
    host: null,
  };
}

async function place(
  pool: Pool,
  userId: string,
  wanted: string | null,
  refused: ReadonlyArray<string>,
): Promise<Placement> {
  for (;;) {
    const newCode = randomCode();
    const placement = await placeInLobby(pool, {
      ...LOBBY_LIMITS,
      deployment: deploymentId(),
      userId,
      wanted,
      refused,
      newCode,
      newFreeSeats: freeSeatsIn(newCode, new Map()),
      now: new Date(),
    });
    if (placement !== null) {
      return placement;
    }
  }
}

/** The lobby's answer, or null when it's full or failed. */
async function offer(
  lobby: DurableObjectStub<LobbyObject>,
  url: string,
  userId: string,
  hasSeat: boolean,
): Promise<Response | null> {
  try {
    // None of the client's own headers go on, so it can't name a user.
    const response = await lobby.fetch(url, {
      headers: {
        upgrade: "websocket",
        [USER_ID_HEADER]: userId,
        [HAS_SEAT_HEADER]: String(hasSeat),
      },
    });
    return response.status === CONFLICT ? null : response;
  } catch (error) {
    console.error(error);
    return null;
  }
}
