import { NOT_FOUND, UPGRADE_REQUIRED } from "./status.ts";

const TABLE_SOCKET = new URLPattern({ pathname: "/table/:name/socket" });

export function handleTable(request: Request): Response {
  if (!TABLE_SOCKET.test(request.url)) {
    return new Response(null, { status: NOT_FOUND });
  }
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response(null, {
      status: UPGRADE_REQUIRED,
      headers: { upgrade: "websocket" },
    });
  }
  return new Response(null, { status: NOT_FOUND });
}
