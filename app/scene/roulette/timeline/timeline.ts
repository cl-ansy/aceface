import { applyClientEvent, publicView } from "@aceface/engine/roulette";
import type {
  ClientEvent,
  PublicView,
  TableView,
} from "@aceface/engine/roulette";

import { createInstancePool } from "@/scene/common/timeline/instancePool";
import { createPlayback } from "@/scene/common/timeline/playback";
import type {
  GameMotion,
  LandedEvent as GameLandedEvent,
  Playback,
  PlaybackControls,
} from "@/scene/common/timeline/playback";
import { createResultsHold } from "@/scene/common/timeline/resultsHold";
import type { SpinFrame } from "@/scene/roulette/timeline/spin";
import type { SpinSounds } from "@/scene/roulette/timeline/spinSounds";
import {
  BALL_LANDS_MS,
  MAX_BACKLOG_MS,
  WATCH_LANDED_MS,
} from "@/scene/roulette/timeline/timing";
import { createWheelPlayer } from "@/scene/roulette/timeline/wheelPlayer";
import type { WheelPlayer } from "@/scene/roulette/timeline/wheelPlayer";

export type LandedEvent = GameLandedEvent<PublicView, ClientEvent>;

/** Roulette's playback. It has no pieces in a pool, only the wheel and its ball. The view it displays loses its last round once that's cleared. */
export type Timeline = Playback<
  never,
  never,
  TableView,
  PublicView,
  ClientEvent
> & {
  /** Where the wheel and the ball are at `now`. */
  wheel(now: number): SpinFrame;
};

function createRouletteMotion(
  wheel: WheelPlayer,
  playback: PlaybackControls<PublicView, ClientEvent>,
  sounds: SpinSounds | undefined,
): GameMotion<TableView, PublicView, ClientEvent> {
  let wasRolling = false;
  const hold = createResultsHold(playback, {
    endedAt: ({ ballLandsAt }) => ballLandsAt,
    // The camera follows a ball it has seen roll, and leaves the wheel this long after unless you leave it first, even when the roll is cut short.
    holdsFrom: (now) => (wasRolling ? now + WATCH_LANDED_MS : now),
    clear: () => undefined,
  });
  return {
    publicView,
    applyClientEvent,
    shown: hold.shown,
    rest(view, now) {
      hold.rest(view, now);
      // The ball stays in its pocket once the round is cleared.
      wheel.rest(view.lastRound?.pocket ?? null);
    },
    startOf(event, { last }, now) {
      const afterOthers = Math.max(now, last?.end ?? now);
      return event.type === "betsLocked"
        ? Math.max(afterOthers, wheel.stopsAt() ?? now)
        : afterOthers;
    },
    play(event, _before, after, start) {
      hold.follow(after);
      if (event.type !== "numberDrawn") {
        return start;
      }
      wheel.start(event.pocket, start);
      sounds?.start(start);
      return start + BALL_LANDS_MS;
    },
    advance(now) {
      hold.clearIfDue(now);
      sounds?.advance(now);
    },
    playWithoutMotion: (now) => sounds?.playWithoutMotion(now),
    stop() {
      wheel.finish();
      sounds?.stop();
    },
    landed(now) {
      hold.landed(now);
      wasRolling = (playback.displayed()?.round ?? null) !== null;
    },
    close() {
      hold.close();
      sounds?.stop();
    },
  };
}

export function createTimeline({
  onWake,
  sounds,
  onError,
}: {
  onWake: () => void;
  /** Left out for a silent wheel. */
  sounds?: SpinSounds;
  /** Hears an update the timeline couldn't play. It lands the update's view instead. */
  onError?: (error: unknown) => void;
}): Timeline {
  const wheel = createWheelPlayer();
  const playback = createPlayback({
    pool: createInstancePool<never, never, ClientEvent>({
      capacity: {},
      pieceOf: (key) => key,
      jitterSeed: () => null,
    }),
    motion: (controls: PlaybackControls<PublicView, ClientEvent>) =>
      createRouletteMotion(wheel, controls, sounds),
    maxBacklogMs: MAX_BACKLOG_MS,
    onWake,
    onError,
  });
  return {
    ...playback,
    // The wheel turns on after the round's last event has landed.
    advance(now) {
      const isPlaying = playback.advance(now);
      return isPlaying || (wheel.stopsAt() ?? now) > now;
    },
    wheel: (now) => wheel.frame(now),
  };
}
