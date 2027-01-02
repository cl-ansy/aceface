import type { Pool } from "pg";
import { z } from "zod";

import { API_PATHS, AUTH_BASE_PATH, AUTH_PATHS } from "../apiContract.ts";
import type { OwnAccountErrorCode } from "../apiContract.ts";
import { AUTH_ROUTES, createAuth, SIGN_IN_ROUTES } from "./accounts/auth.ts";
import { readBody } from "./body.ts";
import { postCanvasFailure } from "./canvasFailure.ts";
import { errorResponse } from "./errorResponse.ts";
import { PLAYER_ROUTES } from "./player.ts";
import { requestPool } from "./postgres.ts";
import {
  CONFLICT,
  FORBIDDEN,
  INTERNAL_SERVER_ERROR,
  NOT_FOUND,
  PAYLOAD_TOO_LARGE,
  TOO_MANY_REQUESTS,
  UNAUTHORIZED,
} from "./status.ts";

/** Over the longest email and password, with every character escaped. */
const MAX_AUTH_BODY_BYTES = 4096;
const GUEST_SIGN_IN_ROUTE = `POST ${AUTH_BASE_PATH}${AUTH_PATHS.guestSignIn}`;
const uuidSchema = z.uuid();
const CANVAS_FAILURES_ROUTE = `POST ${API_PATHS.canvasFailures}`;

export async function handleApi(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const pool = requestPool();
  try {
    return await routeApi(request, env, pool);
  } catch (error) {
    console.error(error);
    return new Response(null, { status: INTERNAL_SERVER_ERROR });
  } finally {
    ctx.waitUntil(pool.end());
  }
}

async function routeApi(
  request: Request,
  env: Env,
  pool: Pool,
): Promise<Response> {
  const { origin, pathname } = new URL(request.url);
  // The session cookie is SameSite=Lax; this holds if a browser sends it anyway.
  // Better Auth checks only a request with a cookie, and an answer to one
  // without can still clear it.
  if (request.method !== "GET" && request.headers.get("origin") !== origin) {
    return new Response(null, { status: FORBIDDEN });
  }
  const routeName = `${request.method} ${pathname}`;
  if (AUTH_ROUTES.has(routeName)) {
    const body = await readBody(request, MAX_AUTH_BODY_BYTES);
    if (body === null) {
      return Response.json(
        {
          code: "BODY_TOO_LARGE" satisfies OwnAccountErrorCode,
          message: "The body is too large",
        },
        { status: PAYLOAD_TOO_LARGE },
      );
    }
    const auth = createAuth(env, origin, pool);
    const { url, method } = request;
    const headers = new Headers(request.headers);
    if (SIGN_IN_ROUTES.has(routeName)) {
      if (!(await hasSession(auth, headers))) {
        // The anonymous plugin looks up the request's session after a sign-in,
        // and for one that has ended it clears the new session's cookies.
        headers.delete("cookie");
      } else if (routeName === GUEST_SIGN_IN_ROUTE) {
        // The new guest's cookie would replace that session's.
        return new Response(null, { status: CONFLICT });
      }
    }
    return auth.handler(
      new Request(url, { method, headers, body: body === "" ? null : body }),
    );
  }
  if (routeName === CANVAS_FAILURES_ROUTE) {
    return postCanvasFailure(request, env.CANVAS_FAILURE_LIMIT);
  }
  const route = PLAYER_ROUTES.get(routeName);
  if (route === undefined) {
    return new Response(null, { status: NOT_FOUND });
  }
  const { headers, response: session } = await createAuth(
    env,
    origin,
    pool,
  ).api.getSession({
    headers: request.headers,
    // The page asks this before each socket, whose own check skips the cache too.
    query: { disableCookieCache: pathname === API_PATHS.me },
    returnHeaders: true,
  });
  // A cookie from before the move to Postgres is trusted for as long as its cache
  // lasts, and its player's id isn't a uuid, which every query would fail on.
  if (session === null || !uuidSchema.safeParse(session.user.id).success) {
    return new Response(null, { status: UNAUTHORIZED });
  }
  // Never a 401, or the page makes a new guest.
  if (session.user.banned === true) {
    return errorResponse("banned", FORBIDDEN);
  }
  const { id, email, isAnonymous, name, username } = session.user;
  const { success: isWithinLimit } = await env.PLAYER_REQUEST_LIMIT.limit({
    key: `${routeName} ${id}`,
  });
  const response = isWithinLimit
    ? await route(request, pool, {
        id,
        isAnonymous: isAnonymous === true,
        email: isAnonymous === true ? null : email,
        name: username ?? name,
        canPickName: isAnonymous !== true && typeof username !== "string",
      })
    : errorResponse("tooManyRequests", TOO_MANY_REQUESTS);
  // Better Auth renews the session as it reads it, and only these keep it going.
  for (const cookie of headers.getSetCookie()) {
    response.headers.append("set-cookie", cookie);
  }
  return response;
}

async function hasSession(
  auth: ReturnType<typeof createAuth>,
  headers: Headers,
): Promise<boolean> {
  const session = await auth.api.getSession({
    headers,
    query: { disableCookieCache: true, disableRefresh: true },
  });
  return session !== null;
}
