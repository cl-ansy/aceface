import { handleApi } from "./api.ts";
import { NOT_FOUND } from "./status.ts";
import { handleTable } from "./tableSocket.ts";

export { TableObject } from "./table/tableObject.ts";

export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) {
      return handleApi(request, env, ctx);
    }
    if (pathname.startsWith("/table/")) {
      return handleTable(request, env, ctx);
    }
    return new Response(null, { status: NOT_FOUND });
  },
} satisfies ExportedHandler<Env>;
