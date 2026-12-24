import type { RouteError, RouteRefusal } from "../apiContract.ts";

export function errorResponse(error: RouteError, status: number): Response {
  return Response.json({ error } satisfies RouteRefusal, { status });
}
