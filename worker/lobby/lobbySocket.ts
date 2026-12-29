import { exports } from "cloudflare:workers";
import type { Pool } from "pg";

import { lobbySocketPath } from "../../apiContract.ts";
import { deploymentId } from "./deployment.ts";
import { placeInLobby } from "./lobbies.ts";
import type { Placement } from "./lobbies.ts";
import { randomCode, parseLobbyCode } from "./lobbyCodes.ts";
import { LOBBY_LIMITS, LOST_MS } from "./lobbyConfig.ts";
import { GAMES_HEADER, HAS_SEAT_HEADER } from "./lobbyObject.ts";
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

/** Only a lobby's object knows if it has room, so each that's full has the player placed again. One that fails doesn't, or a bad deploy would have each visitor open more lobbies. */
async function openLobby(
  url: string,
  wanted: string | null,
  pool: Pool,
  userId: string,
): Promise<Opened> {
  const refused: Array<string> = [];
  while (refused.length < MAX_OFFERS) {
    const { code, hasSeat, games } = await place(pool, userId, wanted, refused);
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
    if (response.status !== CONFLICT) {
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
    const now = Date.now();
    const placement = await placeInLobby(pool, {
      ...LOBBY_LIMITS,
      deployment: deploymentId(),
      userId,
      wanted,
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
