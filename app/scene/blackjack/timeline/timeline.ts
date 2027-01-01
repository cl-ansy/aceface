import type {
  ClientEvent,
  PublicView,
  TableView,
} from "@aceface/engine/blackjack";

import type { Piece, PieceKey } from "@/scene/blackjack/pieces/layout";
import { standingShoe } from "@/scene/blackjack/pieces/shoeStackBody";
import type { ShoeBody } from "@/scene/blackjack/pieces/shoeStackBody";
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
import type { CueListener } from "@/scene/common/timeline/soundCues";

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
  /** Every block of cards on the table: the shoe or a shuffle's piles, then the discards. */
  cardBlocks(): ShoeBody;
};

function emptyShoe(): ShoeBody {
  return standingShoe(null);
}

export function createTimeline({
  onWake,
  onError,
  onCues,
}: {
  onWake: () => void;
  /** Hears an update the timeline couldn't play. It lands the update's view instead. */
  onError?: (error: unknown) => void;
  /** Hears the sounds the moves make, as they get to them. */
  onCues?: CueListener;
}): Timeline {
  const pool = createTablePool(onCues);
  const shuffles = createShufflePlayer(pool);
  let cardBlocks = emptyShoe;
  const playback = createPlayback({
    pool,
    motion(controls: PlaybackControls<PublicView, ClientEvent>) {
      const motion = createBlackjackMotion(pool, shuffles, controls);
      cardBlocks = motion.blocks;
      return motion;
    },
    maxBacklogMs: MAX_BACKLOG_MS,
    onWake,
    onError,
  });
  return {
    ...playback,
    shuffle: () => shuffles.frame(),
    cardBlocks: () => cardBlocks(),
  };
}
