import { exports } from "cloudflare:workers";
import type { Pool } from "pg";

import {
  parseLobbyTable,
  PERMANENT_TABLES,
  tableSocketPath,
} from "../apiContract.ts";
import { deploymentId } from "./lobby/deployment.ts";
import { visitLobbyTable } from "./lobby/lobbies.ts";
import { listedTables } from "./lobby/lobbyTables.ts";
import { USER_ID_HEADER } from "./playerSockets.ts";
import { openPlayerSocket } from "./socketUpgrade.ts";
import type { Opened } from "./socketUpgrade.ts";
import { NOT_FOUND } from "./status.ts";
import { visitTable } from "./table/tableCodes.ts";
import { tableName } from "./table/tables.ts";

const TABLE_SOCKET = new URLPattern({ pathname: tableSocketPath(":name") });

export async function handleTable(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const name = tableName(
    TABLE_SOCKET.exec(request.url)?.pathname.groups.name ?? "",
  );
  return name === null
    ? new Response(null, { status: NOT_FOUND })
    : openPlayerSocket(request, env, ctx, (pool, userId) =>
        openTable(request.url, name, pool, userId),
      );
}

async function openTable(
  url: string,
  name: string,
  pool: Pool,
  userId: string,
): Promise<Opened> {
  if (!(await visit(pool, name, userId))) {
    return { response: new Response(null, { status: NOT_FOUND }), host: null };
  }
  // None of the client's own headers go on, so it can't name a user.
  const table = exports.TableObject.getByName(name);
  const response = await table.fetch(url, {
    headers: { upgrade: "websocket", [USER_ID_HEADER]: userId },
  });
  return { response, host: table };
}

/** Whether the table is there to open. Postgres has the visit from then on. */
async function visit(
  pool: Pool,
  name: string,
  userId: string,
): Promise<boolean> {
  if (PERMANENT_TABLES.includes(name)) {
    return true;
  }
  const now = new Date();
  const lobbyTable = parseLobbyTable(name);
  if (lobbyTable === null) {
    return visitTable(pool, name, userId, now);
  }
  const { lobby, game, number } = lobbyTable;
  return visitLobbyTable(pool, {
    deployment: deploymentId(),
    lobbyCode: lobby,
    tableName: name,
    game,
    number,
    isListed: listedTables(lobby, null).includes(name),
    userId,
    now,
  });
}
