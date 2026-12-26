import type {
  ClientEvent,
  PublicView,
  TableView,
} from "@aceface/engine/blackjack";

import type { Piece, PieceKey } from "@/scene/blackjack/pieces/layout";
import { createBlackjackMotion } from "@/scene/blackjack/timeline/motion";
import type { ShuffleFrame } from "@/scene/blackjack/timeline/shuffle";
import { createShufflePlayer } from "@/scene/blackjack/timeline/shufflePlayer";
import { createTablePool } from "@/scene/blackjack/timeline/tablePool";
import { MAX_BACKLOG_MS } from "@/scene/blackjack/timeline/timing";
import { createPlayback } from "@/scene/common/timeline/playback";
import type {
  DisplayedListener as GameDisplayedListener,
  LandedEvent as GameLandedEvent,
  Playback,
  PlaybackControls,
} from "@/scene/common/timeline/playback";

export type LandedEvent = GameLandedEvent<PublicView, ClientEvent>;
export type DisplayedListener = GameDisplayedListener<PublicView, ClientEvent>;

/** Blackjack's playback. The view it displays loses its last round once that's cleared. */
export type Timeline = Playback<
  PieceKey,
  Piece,
  TableView,
  PublicView,
  ClientEvent
> & {
  /** The shoe's cards as a shuffle has them now, or null while they stand in the shoe. */
  shuffle(): ShuffleFrame | null;
};

export function createTimeline({
  onWake,
  onError,
}: {
  onWake: () => void;
  /** Hears an update the timeline couldn't play. It lands the update's view instead. */
  onError?: (error: unknown) => void;
}): Timeline {
  const pool = createTablePool();
  const shuffles = createShufflePlayer(pool);
  const playback = createPlayback({
    pool,
    motion: (controls: PlaybackControls<PublicView, ClientEvent>) =>
      createBlackjackMotion(pool, shuffles, controls),
    maxBacklogMs: MAX_BACKLOG_MS,
    onWake,
    onError,
  });
  return { ...playback, shuffle: () => shuffles.frame() };
}
