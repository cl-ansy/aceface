import { AUTH_ROUTES, createAuth } from "./auth.ts";
import { PLAYER_ROUTES } from "./player.ts";
import {
  FORBIDDEN,
  INTERNAL_SERVER_ERROR,
  NOT_FOUND,
  UNAUTHORIZED,
} from "./status.ts";

const ME_PATH = "/api/me";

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
  // The session cookie is SameSite=Lax; this holds if a browser sends it anyway.
  // Better Auth checks only a request with a cookie, and an answer to one
  // without can still clear it.
  if (request.method !== "GET" && request.headers.get("origin") !== origin) {
    return new Response(null, { status: FORBIDDEN });
  }
  const routeName = `${request.method} ${pathname}`;
  if (AUTH_ROUTES.has(routeName)) {
    return createAuth(env, origin).handler(request);
  }
  const route = PLAYER_ROUTES.get(routeName);
  if (route === undefined) {
    return new Response(null, { status: NOT_FOUND });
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
  const { id, email, emailVerified, isAnonymous } = session.user;
  const response = await route(request, env.DB, {
    id,
    isAnonymous: isAnonymous === true,
    email: isAnonymous === true ? null : email,
    isEmailConfirmed: emailVerified,
  });
  // Better Auth renews the session as it reads it, and only these keep it going.
  for (const cookie of headers.getSetCookie()) {
    response.headers.append("set-cookie", cookie);
  }
  return response;
}
