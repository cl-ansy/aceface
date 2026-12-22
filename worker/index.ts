import { NOT_FOUND } from "./status.ts";
import { handleTable } from "./table.ts";

export default {
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/table/")) {
      return handleTable(request);
    }
    return new Response(null, { status: NOT_FOUND });
  },
} satisfies ExportedHandler<Env>;
