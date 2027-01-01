import { createRoot } from "react-dom/client";
import { invalidate } from "@react-three/fiber";
import type { Store } from "jotai";

import { soundPlayer } from "@/audio/soundPlayer";
import ReplayPanel from "@/dev/ReplayPanel";
import {
  areChipsYours,
  createTableSounds,
} from "@/scene/blackjack/tableSounds";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { bindMotionPreferences } from "@/scene/common/timeline/motionPreferences";

/** Binds the table to a scenario replay instead of a live connection, with its panel in a root of its own. */
export function startReplay(store: Store): void {
  const timeline = createTimeline({
    onWake: () => invalidate(),
    onCues: createTableSounds(soundPlayer, (seat) =>
      areChipsYours(store, seat),
    ),
  });
  bindMotionPreferences(timeline, window);
  const container = document.createElement("div");
  document.body.append(container);
  createRoot(container).render(
    <ReplayPanel store={store} timeline={timeline} />,
  );
}
