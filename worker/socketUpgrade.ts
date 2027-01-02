import type { Pool } from "pg";

import { canSessionPlay } from "./accounts/accountWrites.ts";
import { createAuth } from "./accounts/auth.ts";
import { requestPool } from "./postgres.ts";
import {
  FORBIDDEN,
  INTERNAL_SERVER_ERROR,
  UNAUTHORIZED,
  UPGRADE_REQUIRED,
} from "./status.ts";

export type Opened = {
  readonly response: Response;
  /** The object that has the socket, or null when none was asked for one. */
  readonly host: {
    readonly recheckSessions: (userId: string) => Promise<void>;
  } | null;
};

/** Has `open` answer a request for a socket, once it's known to come from one of our pages and whose it is. */
export async function openPlayerSocket(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  open: (pool: Pool, userId: string) => Promise<Opened>,
): Promise<Response> {
  const pool = requestPool();
  try {
    return await openChecked(request, env, pool, open);
  } catch (error) {
    console.error(error);
    return new Response(null, { status: INTERNAL_SERVER_ERROR });
  } finally {
    ctx.waitUntil(pool.end());
  }
}

async function openChecked(
  request: Request,
  env: Env,
  pool: Pool,
  open: (pool: Pool, userId: string) => Promise<Opened>,
): Promise<Response> {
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
  if (session.user.banned === true) {
    return new Response(null, { status: FORBIDDEN });
  }
  const { response, host } = await open(pool, session.user.id);
  // One that ended, or whose player was banned, since it was read has already had its sockets closed.
  if (host !== null && !(await canSessionPlay(pool, session.session.id))) {
    await host.recheckSessions(session.user.id);
  }
  return response;
}
