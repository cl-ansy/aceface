import { createAuth } from "./auth.ts";
import { postCanvasFailure } from "./canvasFailure.ts";
import { PLAYER_ROUTES } from "./player.ts";
import {
  FORBIDDEN,
  INTERNAL_SERVER_ERROR,
  NOT_FOUND,
  UNAUTHORIZED,
} from "./status.ts";

const ME_PATH = "/api/me";
const CANVAS_FAILURES_ROUTE = "POST /api/canvas-failures";

export async function handleApi(request: Request, env: Env): Promise<Response> {
  try {
    return await routeApi(request, env);
  } catch (error) {
    console.error(error);
    return new Response(null, { status: INTERNAL_SERVER_ERROR });
  }
}

async function routeApi(request: Request, env: Env): Promise<Response> {
  const { origin, pathname } = new URL(request.url);
  if (pathname.startsWith("/api/auth/")) {
    return createAuth(env, origin).handler(request);
  }
  const routeName = `${request.method} ${pathname}`;
  const route = PLAYER_ROUTES.get(routeName);
  if (route === undefined && routeName !== CANVAS_FAILURES_ROUTE) {
    return new Response(null, { status: NOT_FOUND });
  }
  // The session cookie is SameSite=Lax; this holds if a browser sends it anyway.
  if (request.method !== "GET" && request.headers.get("origin") !== origin) {
    return new Response(null, { status: FORBIDDEN });
  }
  if (route === undefined) {
    return postCanvasFailure(request);
  }
  const { headers, response: session } = await createAuth(
    env,
    origin,
  ).api.getSession({
    headers: request.headers,
    // The page asks this before each socket, whose own check skips the cache too.
    query: { disableCookieCache: pathname === ME_PATH },
    returnHeaders: true,
  });
  if (session === null) {
    return new Response(null, { status: UNAUTHORIZED });
  }
  const { id, email, isAnonymous } = session.user;
  const response = await route(request, env.DB, {
    id,
    isAnonymous: isAnonymous === true,
    email: isAnonymous === true ? null : email,
  });
  // Better Auth renews the session as it reads it, and only these keep it going.
  for (const cookie of headers.getSetCookie()) {
    response.headers.append("set-cookie", cookie);
  }
  return response;
}
