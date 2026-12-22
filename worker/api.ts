import { createAuth } from "./auth.ts";
import { PLAYER_ROUTES } from "./player.ts";
import { INTERNAL_SERVER_ERROR, NOT_FOUND, UNAUTHORIZED } from "./status.ts";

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
  const auth = createAuth(env, origin);
  if (pathname.startsWith("/api/auth/")) {
    return auth.handler(request);
  }
  const route = PLAYER_ROUTES.get(`${request.method} ${pathname}`);
  if (route === undefined) {
    return new Response(null, { status: NOT_FOUND });
  }
  const { headers, response: session } = await auth.api.getSession({
    headers: request.headers,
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
