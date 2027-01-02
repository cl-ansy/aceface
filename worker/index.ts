import { ADMIN_PATH } from "../apiContract.ts";
import { handleAdmin } from "./admin.ts";
import { handleApi } from "./api.ts";
import { handleLobby } from "./lobby/lobbySocket.ts";
import { NOT_FOUND } from "./status.ts";
import { handleTable } from "./tableSocket.ts";

export { LobbyObject } from "./lobby/lobbyObject.ts";
export { TableObject } from "./table/tableObject.ts";

export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) {
      return handleApi(request, env, ctx);
    }
    if (pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`)) {
      return handleAdmin(request, env, ctx);
    }
    if (pathname.startsWith("/table/")) {
      return handleTable(request, env, ctx);
    }
    if (pathname.startsWith("/lobby/")) {
      return handleLobby(request, env, ctx);
    }
    return new Response(null, { status: NOT_FOUND });
  },
} satisfies ExportedHandler<Env>;
