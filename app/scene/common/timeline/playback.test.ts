import { describe, expect, it } from "vitest";

import { FACE_UP_ROLL, LEVEL_PITCH } from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import { createInstancePool } from "@/scene/common/timeline/instancePool";
import { createPlayback } from "@/scene/common/timeline/playback";
import type {
  GameMotion,
  PlaybackControls,
} from "@/scene/common/timeline/playback";
import { easeOutQuad } from "@/scene/common/timeline/tracks";

/** A made-up game: one marker that a roll slides along and a bell leaves alone. */
type TrackView = {
  readonly seq: number;
  readonly spot: number;
  readonly note?: string;
};
type TrackEvent = { readonly seq: number } & (
  | { readonly type: "rolled"; readonly spot: number }
  | { readonly type: "belled" }
);

const ROLL_MS = 100;
const MAX_BACKLOG_MS = 250;
const MARKER = "marker";
const START: TrackView = { seq: 0, spot: 0 };
const BROKEN_SPOT = -1;

function poseAt(spot: number): Pose {
  return {
    x: spot,
    y: 0,
    z: 0,
    yaw: 0,
    roll: FACE_UP_ROLL,
    pitch: LEVEL_PITCH,
  };
}

function applyEvent(view: TrackView, event: TrackEvent): TrackView {
  return {
    seq: event.seq,
    spot: event.type === "rolled" ? event.spot : view.spot,
  };
}

function startTrack(
  extra: Partial<GameMotion<TrackView, TrackView, TrackEvent>> = {},
) {
  const errors: Array<unknown> = [];
  const heard: Array<{ spot: number; landed: ReadonlyArray<number> }> = [];
  const given: { controls?: PlaybackControls<TrackView, TrackEvent> } = {};
  const pool = createInstancePool({
    capacity: { marker: 1 },
    pieceOf: () => "marker" as const,
    jitterSeed: (_key: string, _event: TrackEvent | null) => null,
  });
  const playback = createPlayback({
    pool,
    motion: (
      controls: PlaybackControls<TrackView, TrackEvent>,
    ): GameMotion<TrackView, TrackView, TrackEvent> => {
      given.controls = controls;
      return {
        publicView: (view) => view,
        applyClientEvent: applyEvent,
        rest: ({ spot }) => pool.rest(MARKER, { pose: poseAt(spot), layer: 0 }),
        startOf: (_event, { last }, now) => Math.max(now, last?.end ?? now),
        play(event, _before, _after, start) {
          if (event.type === "belled") {
            return start;
          }
          if (event.spot === BROKEN_SPOT) {
            throw new Error("Off the track");
          }
          return pool.play(
            {
              kind: "move",
              piece: "marker",
              key: MARKER,
              path: () => [
                {
                  to: poseAt(event.spot),
                  durationMs: ROLL_MS,
                  easing: easeOutQuad,
                },
              ],
              delayMs: 0,
              layer: 0,
              layerChange: null,
            },
            event,
            start,
          );
        },
        advance: () => undefined,
        stop: () => undefined,
        ...extra,
      };
    },
    maxBacklogMs: MAX_BACKLOG_MS,
    onWake: () => undefined,
    onError: (error) => errors.push(error),
  });
  playback.subscribe((view, landed) => {
    heard.push({
      spot: view.spot,
      landed: landed.map(({ event }) => event.seq),
    });
  });
  playback.receive({ kind: "snapshot", view: START }, 0);

  let view = START;
  return {
    playback,
    errors,
    heard,
    reshow: () => given.controls?.reshow(),
    /** Sends one update that rolls the marker to each spot in turn. */
    roll(spots: ReadonlyArray<number>, now = 0, skipped = 0) {
      const events = spots.map((spot, index): TrackEvent => ({
        type: "rolled",
        spot,
        seq: view.seq + skipped + index + 1,
      }));
      view = events.reduce(applyEvent, view);
      playback.receive({ kind: "update", view, events }, now);
    },
    bell(now = 0) {
      const event: TrackEvent = { type: "belled", seq: view.seq + 1 };
      view = applyEvent(view, event);
      playback.receive({ kind: "update", view, events: [event] }, now);
    },
    markerX: () => playback.frameFor(MARKER)?.pose.x,
  };
}

describe("the playback", () => {
  it("shows an event's view only once its motion has landed", () => {
    const { playback, roll } = startTrack();
    roll([1, 2]);

    const spots = [ROLL_MS - 1, ROLL_MS, 2 * ROLL_MS - 1, 2 * ROLL_MS].map(
      (now) => {
        playback.advance(now);
        return playback.displayed()?.spot;
      },
    );

    expect(spots).toEqual([0, 1, 1, 2]);
  });

  it("lands an event that moves nothing with the one before it", () => {
    const { playback, heard, roll, bell } = startTrack();
    roll([1]);
    bell();

    playback.advance(ROLL_MS);

    expect(heard.at(-1)).toEqual({ spot: 1, landed: [1, 2] });
  });

  it("asks for frames until everything has landed", () => {
    const { playback, roll } = startTrack();
    roll([1]);

    const moving = [ROLL_MS - 1, ROLL_MS].map((now) => playback.advance(now));

    expect(moving).toEqual([true, false]);
  });

  it("goes straight to the update's view after a gap in seq", () => {
    const { playback, roll, markerX } = startTrack();
    roll([1]);

    roll([5], 0, 1);

    expect([playback.displayed()?.spot, markerX()]).toEqual([5, 5]);
  });

  it("lands the update's view when an event can't be played", () => {
    const { playback, roll, markerX } = startTrack();

    roll([1, BROKEN_SPOT, 3]);

    expect([playback.displayed()?.spot, markerX()]).toEqual([3, 3]);
  });

  it("reports an event that can't be played", () => {
    const { errors, roll } = startTrack();

    roll([BROKEN_SPOT]);

    expect(errors).toEqual([new Error("Off the track")]);
  });

  it("lands a backlog past its limit when more arrives", () => {
    const { playback, roll } = startTrack();
    roll([1, 2, 3]);

    roll([4], 3 * ROLL_MS - MAX_BACKLOG_MS - 1);

    expect(playback.displayed()?.spot).toBe(3);
  });

  it("keeps playing a backlog at its limit", () => {
    const { playback, roll } = startTrack();
    roll([1, 2, 3]);

    roll([4], 3 * ROLL_MS - MAX_BACKLOG_MS);

    expect(playback.displayed()?.spot).toBe(0);
  });

  it("lands an update at once in instant mode", () => {
    const { playback, roll, markerX } = startTrack();
    playback.setInstant("reducedMotion", true, 0);

    roll([1, 2]);
    playback.advance(0);

    expect([playback.displayed()?.spot, markerX()]).toEqual([2, 2]);
  });

  it("lands what's queued when instant mode turns on", () => {
    const { playback, heard, roll } = startTrack();
    roll([1, 2]);

    playback.setInstant("hidden", true, 0);

    expect(heard.at(-1)).toEqual({ spot: 2, landed: [1, 2] });
  });

  it("puts queued views through `shown` again on reshow", () => {
    const labels = { note: "before" };
    const { playback, roll, reshow } = startTrack({
      shown: (view) => ({ ...view, ...labels }),
    });
    playback.advance(0);
    roll([1]);
    labels.note = "after";

    reshow();

    const notes = [0, ROLL_MS].map((now) => {
      playback.advance(now);
      return playback.displayed()?.note;
    });
    expect(notes).toEqual(["after", "after"]);
  });
});
