import type { Store } from "jotai";

import { request } from "@/session/request";
import { connectionStatusAtom } from "@/state/table";

const PAGE_PATH = "/";

/**
 * Says whether a deploy has replaced this page's files. A deploy restarts
 * every table, so an open page comes online again after one, and looks for its
 * own script in the page a new visitor gets. No answer changes nothing.
 */
export function watchForNewVersion(
  store: Store,
  scriptUrl: string,
): () => boolean {
  const scriptPath = new URL(scriptUrl).pathname;
  let isOut = false;

  async function check(): Promise<void> {
    const response = await request(PAGE_PATH, { cache: "no-cache" });
    if (response?.ok !== true) {
      return;
    }
    const page = await response.text().catch(() => null);
    if (page !== null && !page.includes(scriptPath)) {
      isOut = true;
    }
  }

  store.sub(connectionStatusAtom, () => {
    if (!isOut && store.get(connectionStatusAtom) === "online") {
      void check();
    }
  });
  return () => isOut;
}
