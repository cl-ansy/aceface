import { exports } from "cloudflare:workers";
import type { Pool } from "pg";

import { PERMANENT_TABLES, tableSocketPath } from "../apiContract.ts";
import { isSessionStored } from "./accounts/accountWrites.ts";
import { createAuth } from "./accounts/auth.ts";
import { requestPool } from "./postgres.ts";
import {
  FORBIDDEN,
  INTERNAL_SERVER_ERROR,
  NOT_FOUND,
  UNAUTHORIZED,
  UPGRADE_REQUIRED,
} from "./status.ts";
import { visitTable } from "./table/tableCodes.ts";
import { USER_ID_HEADER } from "./table/tableObject.ts";
import { tableName } from "./table/tables.ts";

const TABLE_SOCKET = new URLPattern({ pathname: tableSocketPath(":name") });

export async function handleTable(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const pool = requestPool();
  try {
    return await openSocket(request, env, pool);
  } catch (error) {
    console.error(error);
    return new Response(null, { status: INTERNAL_SERVER_ERROR });
  } finally {
    ctx.waitUntil(pool.end());
  }
}

async function openSocket(
  request: Request,
  env: Env,
  pool: Pool,
): Promise<Response> {
  const name = tableName(
    TABLE_SOCKET.exec(request.url)?.pathname.groups.name ?? "",
  );
  if (name === null) {
    return new Response(null, { status: NOT_FOUND });
  }
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response(null, {
      status: UPGRADE_REQUIRED,
      headers: { upgrade: "websocket" },
    });
  }
  // Browsers don't hold a WebSocket to the same-origin policy, but they always send its Origin.
  const { origin } = new URL(request.url);
  if (request.headers.get("origin") !== origin) {
    return new Response(null, { status: FORBIDDEN });
  }
  // A renewed session's cookie has no way back from here, so /api/me renews it.
  // The cached one would still open a socket for a player who has signed out.
  const session = await createAuth(env, origin, pool).api.getSession({
    headers: request.headers,
    query: { disableRefresh: true, disableCookieCache: true },
  });
  if (session === null) {
    return new Response(null, { status: UNAUTHORIZED });
  }
  if (
    !PERMANENT_TABLES.includes(name) &&
    !(await visitTable(pool, name, session.user.id, new Date()))
  ) {
    return new Response(null, { status: NOT_FOUND });
  }
  // None of the client's own headers go on, so it can't name a user.
  const table = exports.TableObject.getByName(name);
  const response = await table.fetch(request.url, {
    headers: { upgrade: "websocket", [USER_ID_HEADER]: session.user.id },
  });
  // One that ended since it was read has already had its sockets closed.
  if (!(await isSessionStored(pool, session.session.id))) {
    await table.recheckSessions(session.user.id);
  }
  return response;
}
