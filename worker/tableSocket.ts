import { exports } from "cloudflare:workers";

import { tableSocketPath } from "../apiContract.ts";
import { createAuth } from "./accounts/auth.ts";
import {
  FORBIDDEN,
  INTERNAL_SERVER_ERROR,
  NOT_FOUND,
  UNAUTHORIZED,
  UPGRADE_REQUIRED,
} from "./status.ts";
import { visitTable } from "./table/tableCodes.ts";
import { USER_ID_HEADER } from "./table/tableObject.ts";
import { MAIN_TABLE, tableName } from "./table/tables.ts";

const TABLE_SOCKET = new URLPattern({ pathname: tableSocketPath(":name") });

export async function handleTable(
  request: Request,
  env: Env,
): Promise<Response> {
  try {
    return await openSocket(request, env);
  } catch (error) {
    console.error(error);
    return new Response(null, { status: INTERNAL_SERVER_ERROR });
  }
}

async function openSocket(request: Request, env: Env): Promise<Response> {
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
  const session = await createAuth(env, origin).api.getSession({
    headers: request.headers,
    query: { disableRefresh: true, disableCookieCache: true },
  });
  if (session === null) {
    return new Response(null, { status: UNAUTHORIZED });
  }
  if (
    name !== MAIN_TABLE &&
    !(await visitTable(env.DB, name, session.user.id, new Date()))
  ) {
    return new Response(null, { status: NOT_FOUND });
  }
  // None of the client's own headers go on, so it can't name a user.
  const table = exports.TableObject.getByName(name);
  const response = await table.fetch(request.url, {
    headers: { upgrade: "websocket", [USER_ID_HEADER]: session.user.id },
  });
  // One that ended since it was read has already had its sockets closed.
  if (!(await isStored(env.DB, session.session.id))) {
    await table.recheckSessions(session.user.id);
  }
  return response;
}

async function isStored(db: D1Database, sessionId: string): Promise<boolean> {
  const row = await db
    .prepare(`SELECT 1 FROM "session" WHERE "id" = ?1`)
    .bind(sessionId)
    .first();
  return row !== null;
}
