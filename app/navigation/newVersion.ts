import type { Store } from "jotai";

import { request } from "@/session/request";
import { lobbyStatusAtom } from "@/state/lobby";
import { connectionStatusAtom } from "@/state/table";

const PAGE_PATH = "/";

/**
 * Says whether a deploy has replaced this page's files. A deploy restarts
 * every table and lobby, so an open page comes online again after one, and looks for its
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

  for (const statusAtom of [connectionStatusAtom, lobbyStatusAtom]) {
    store.sub(statusAtom, () => {
      if (!isOut && store.get(statusAtom) === "online") {
        void check();
      }
    });
  }
  return () => isOut;
}
