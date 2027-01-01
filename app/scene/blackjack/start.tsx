import { invalidate } from "@react-three/fiber";
import type { Store } from "jotai";

import { soundPlayer } from "@/audio/soundPlayer";
import { connectedBlackjack } from "@/connection/blackjack";
import { createTableConnection } from "@/connection/createTableConnection";
import type {
  PageWindow,
  ServerAccess,
} from "@/connection/createTableConnection";
import { createTableSounds } from "@/scene/blackjack/tableSounds";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import {
  BLACKJACK_ASSETS,
  pageAssetsAtom,
} from "@/scene/common/loaders/loadingProgress";
import { bindMotionPreferences } from "@/scene/common/timeline/motionPreferences";
import type { MotionWindow } from "@/scene/common/timeline/motionPreferences";
import { bindTableConnection } from "@/state/bindTableConnection";
import { yourSeatsAtom } from "@/state/tableViews";

export { default } from "@/scene/blackjack/Blackjack";

/** Opens a blackjack table, and returns what leaves it. */
export function startBlackjack(
  store: Store,
  win: PageWindow & MotionWindow,
  table: string,
  access: ServerAccess,
): () => void {
  store.set(pageAssetsAtom, BLACKJACK_ASSETS);
  const timeline = createTimeline({
    onWake: () => invalidate(),
    onCues: createTableSounds(soundPlayer, (seat) =>
      store.get(yourSeatsAtom).some((yours) => yours.seat === seat),
    ),
  });
  // Until its scene mounts, which it may never do.
  timeline.setInstant("noScene", true, performance.now());
  const connection = createTableConnection(
    win,
    table,
    connectedBlackjack,
    access,
  );
  const unbind = bindTableConnection(store, connection, timeline);
  const stopFollowingMotion = bindMotionPreferences(timeline, win);
  return () => {
    unbind();
    connection.close();
    stopFollowingMotion();
    timeline.close();
  };
}
