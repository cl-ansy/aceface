import { handleApi } from "./api.ts";
import { NOT_FOUND } from "./status.ts";
import { sweepOldRows } from "./sweep.ts";
import { handleTable } from "./table.ts";

export { TableObject } from "./tableObject.ts";

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/")) {
      return handleApi(request, env);
    }
    if (pathname.startsWith("/table/")) {
      return handleTable(request, env);
    }
    return new Response(null, { status: NOT_FOUND });
  },
  async scheduled(controller, env) {
    await sweepOldRows(env.DB, new Date(controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
