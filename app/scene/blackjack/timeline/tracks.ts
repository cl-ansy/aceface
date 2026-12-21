import type { Pose } from "@/scene/blackjack/pose";

export type Easing = (progress: number) => number;

export const easeInQuad: Easing = (progress) => progress ** 2;

export const easeOutQuad: Easing = (progress) => 1 - (1 - progress) ** 2;

/**
 * The first `share` of an easeOutQuad move's way, as a segment of its own.
 * An easeOutQuad segment over the rest finishes the move as if it were one,
 * when the first takes easeOutQuadTime(share) of the time.
 */
export function easeOutQuadStart(share: number): Easing {
  return (progress) => easeOutQuad(progress * easeOutQuadTime(share)) / share;
}

/** The share of its time an easeOutQuad move takes to cover `share` of its way. */
export function easeOutQuadTime(share: number): number {
  return 1 - Math.sqrt(1 - share);
}

export const easeOutCubic: Easing = (progress) => 1 - (1 - progress) ** 3;

export const easeInOutCubic: Easing = (progress) =>
  progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;

export type Segment = {
  readonly to: Pose;
  readonly durationMs: number;
  readonly easing: Easing;
};

/** A layer to show from a moment in the track, such as a card's face. */
export type LayerChange = {
  readonly layer: number;
  readonly atMs: number;
};

export type Track = {
  readonly start: number;
  readonly from: Pose;
  readonly segments: ReadonlyArray<Segment>;
  readonly layerChange: LayerChange | null;
};

export function trackDuration(track: Pick<Track, "segments">): number {
  return track.segments.reduce(
    (total, { durationMs }) => total + durationMs,
    0,
  );
}

export function trackEnd(track: Track): number {
  return track.start + trackDuration(track);
}

export function finalPose(track: Pick<Track, "from" | "segments">): Pose {
  return track.segments.at(-1)?.to ?? track.from;
}

function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

export function lerpPose(from: Pose, to: Pose, amount: number): Pose {
  return {
    x: lerp(from.x, to.x, amount),
    y: lerp(from.y, to.y, amount),
    z: lerp(from.z, to.z, amount),
    yaw: lerp(from.yaw, to.yaw, amount),
    roll: lerp(from.roll, to.roll, amount),
    pitch: lerp(from.pitch, to.pitch, amount),
  };
}

/** The track's pose at a moment: its start before it begins, its end after it lands. */
export function samplePose(track: Track, now: number): Pose {
  let segmentStart = track.start;
  let from = track.from;
  for (const segment of track.segments) {
    const segmentEnd = segmentStart + segment.durationMs;
    if (now < segmentEnd) {
      const progress = Math.max(0, now - segmentStart) / segment.durationMs;
      return lerpPose(from, segment.to, segment.easing(progress));
    }
    segmentStart = segmentEnd;
    from = segment.to;
  }
  return from;
}
