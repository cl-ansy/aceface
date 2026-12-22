import { createAuth } from "./auth.ts";
import { INTERNAL_SERVER_ERROR, NOT_FOUND } from "./status.ts";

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
  return new Response(null, { status: NOT_FOUND });
}
