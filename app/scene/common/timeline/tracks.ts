import type { Pose } from "@/scene/common/meshes/pose";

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

/** Starts and stops as easeInOutCubic does, with a gentler middle. */
export const smoothstep: Easing = (progress) =>
  progress * progress * (3 - 2 * progress);

const linear: Easing = (progress) => progress;

export type Segment = {
  readonly to: Pose;
  readonly durationMs: number;
  readonly easing: Easing;
  /** The share of its jitter the piece has by the segment's end: all of it when left out. */
  readonly jitterShare?: number;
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

export function lerp(from: number, to: number, amount: number): number {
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

/** The time between two samples of a sampled path. */
const SAMPLE_MS = 20;

/**
 * A path whose parts each keep their own time, such as a turn that ends
 * while a slide speeds up, as short straight segments. A segment has one
 * easing for its whole pose, so a path of a few would stop between them.
 */
export function sampledSegments(
  durationMs: number,
  sampleAt: (progress: number) => Pick<Segment, "to" | "jitterShare">,
): ReadonlyArray<Segment> {
  const samples = Math.ceil(durationMs / SAMPLE_MS);
  return Array.from({ length: samples }, (_, index) => ({
    ...sampleAt((index + 1) / samples),
    durationMs: durationMs / samples,
    easing: linear,
  }));
}

/** How much of its jitter a piece shows at a moment of its track. */
export function sampleJitterShare(track: Track, now: number): number {
  let segmentStart = track.start;
  let from = 1;
  for (const { durationMs, easing, jitterShare = 1 } of track.segments) {
    if (now < segmentStart + durationMs) {
      const progress = Math.max(0, now - segmentStart) / durationMs;
      return lerp(from, jitterShare, easing(progress));
    }
    segmentStart += durationMs;
    from = jitterShare;
  }
  return from;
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
