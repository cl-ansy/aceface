import { exports } from "cloudflare:workers";
import type { Pool } from "pg";

import { PERMANENT_TABLES, tableSocketPath } from "../apiContract.ts";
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
  if (
    !PERMANENT_TABLES.includes(name) &&
    !(await visitTable(pool, name, userId, new Date()))
  ) {
    return { response: new Response(null, { status: NOT_FOUND }), host: null };
  }
  // None of the client's own headers go on, so it can't name a user.
  const table = exports.TableObject.getByName(name);
  const response = await table.fetch(url, {
    headers: { upgrade: "websocket", [USER_ID_HEADER]: userId },
  });
  return { response, host: table };
}
