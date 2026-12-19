import { createRoot } from "react-dom/client";
import type { Store } from "jotai";

import ReplayPanel from "@/dev/ReplayPanel";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";

/** Binds the table to a scenario replay instead of a live connection, with its panel in a root of its own. */
export function startReplay(store: Store, timeline: Timeline): void {
  const container = document.createElement("div");
  document.body.append(container);
  createRoot(container).render(
    <ReplayPanel store={store} timeline={timeline} />,
  );
}
