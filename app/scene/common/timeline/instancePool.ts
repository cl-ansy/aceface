import {
  FACE_UP_ROLL,
  JITTER_OFFSET,
  JITTER_YAW,
  LEVEL_PITCH,
  NO_JITTER,
} from "@/scene/common/meshes/pose";
import type { Jitter, Pose } from "@/scene/common/meshes/pose";
import type { Move, PieceTarget } from "@/scene/common/timeline/moves";
import { hashSeed, seededRandom } from "@/scene/common/timeline/random";
import { createSoundCues } from "@/scene/common/timeline/soundCues";
import type { CueListener } from "@/scene/common/timeline/soundCues";
import type { Easing, Track } from "@/scene/common/timeline/tracks";
import {
  finalPose,
  sampleJitterShare,
  samplePose,
  trackEnd,
} from "@/scene/common/timeline/tracks";

/** What a piece's layer draws in one of its slots. */
export type InstanceFrame<Piece = string> = {
  readonly piece: Piece;
  readonly slot: number;
  readonly pose: Pose;
  readonly layer: number;
  readonly jitter: Jitter;
  readonly visible: boolean;
};

/** A track with its end worked out once, since every frame asks for it. */
type PlayingTrack = Track & { readonly end: number };

type Instance<Key, Piece> = {
  readonly piece: Piece;
  readonly slot: number;
  key: Key | null;
  readonly jitter: Jitter;
  /** When the instance takes on its jitter, from none to all of it; null once it has. */
  jitterIn: {
    readonly start: number;
    readonly end: number;
    readonly easing: Easing;
  } | null;
  /** The share of its jitter the instance shows now. */
  shownJitter: Jitter;
  readonly tracks: Array<PlayingTrack>;
  /** Where the instance ends up once its tracks have played. */
  restPose: Pose;
  restLayer: number;
  pose: Pose;
  layer: number;
  visibleFrom: number;
  freeAt: number | null;
  shown: InstanceFrame<Piece> | null;
};

/** A piece drawn on the table. Only the pool writes its fields. */
export type PooledInstance<Key, Piece> = Readonly<Instance<Key, Piece>>;

export type InstancePool<Key, Piece, Event> = {
  /** Lays a piece at rest at a key. */
  rest(key: Key, target: PieceTarget): void;
  /** Starts a move, after any its piece still has to play, and returns when it ends. `event` is null for a move no event makes. */
  play(move: Move<Key, Piece>, event: Event | null, start: number): number;
  /** Where every piece with a key ends up once its moves have played. */
  restingTargets(): Map<Key, PieceTarget>;
  rename(pairs: ReadonlyArray<readonly [Key, Key]>): void;
  /** Takes every piece off the table, and drops the sounds waiting. */
  clear(): void;
  /** Every track jumps to its end, and the sounds waiting are dropped. */
  landAll(): void;
  /** Plays the waiting sounds that are heard without motion at once, and drops the others. */
  playWithoutMotion(now: number): void;
  /** Moves everything to `now`. */
  advance(now: number): void;
  isMoving(): boolean;
  /** The slots, every piece's, whose frame changed in the last advance. */
  changedInstances(): ReadonlyArray<InstanceFrame<Piece>>;
  /** One past the highest slot in use among the piece's slots. */
  slotCount(piece: Piece): number;
  /** The piece resting at a key, or moving to it. */
  frameFor(key: Key): InstanceFrame<Piece> | undefined;
  /** The next advance reports every slot, empty ones included. */
  redrawAll(): void;
  at(key: Key): PooledInstance<Key, Piece> | undefined;
  /** A piece with no key and no jitter, out of sight until it's shown somewhere and held until it's freed. */
  lend(piece: Piece, pose: Pose, layer: number): PooledInstance<Key, Piece>;
  /** Puts an instance at a pose, or out of sight without one. */
  showAt(instance: PooledInstance<Key, Piece>, pose: Pose | undefined): void;
  /** Shows an instance where it rests again. */
  putBack(instance: PooledInstance<Key, Piece>): void;
  free(instance: PooledInstance<Key, Piece>): void;
};

type PoolConfig<Key, Piece extends string, Event> = {
  /** The most of each piece the meshes can draw at once. */
  readonly capacity: Readonly<Record<Piece, number>>;
  readonly pieceOf: (key: Key) => Piece;
  /**
   * What the jitter of a piece new at a key is seeded from, or null for one
   * that sits exactly at its pose. `event` is null when none brought it.
   */
  readonly jitterSeed: (key: Key, event: Event | null) => number | null;
  /** Hears the sounds of the moves as they get to them. */
  readonly onCues?: CueListener;
};

type Slots<Key, Piece> = {
  readonly slots: Array<Instance<Key, Piece> | null>;
  readonly freed: Set<number>;
};

/** What a freed slot reports. It's hidden, so where it is shows nowhere. */
const HIDDEN_POSE: Pose = {
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  roll: FACE_UP_ROLL,
  pitch: LEVEL_PITCH,
};

function keysOf<Keyed extends object>(
  keyed: Keyed,
): ReadonlyArray<Extract<keyof Keyed, string>> {
  const keys: Array<Extract<keyof Keyed, string>> = [];
  for (const key in keyed) {
    keys.push(key);
  }
  return keys;
}

function jitterFrom(seed: number): Jitter {
  const random = seededRandom(seed);
  const spread = (size: number) => (random() * 2 - 1) * size;
  return {
    x: spread(JITTER_OFFSET),
    z: spread(JITTER_OFFSET),
    yaw: spread(JITTER_YAW),
  };
}

function scaledJitter(jitter: Jitter, amount: number): Jitter {
  return {
    x: jitter.x * amount,
    z: jitter.z * amount,
    yaw: jitter.yaw * amount,
  };
}

function frameOf<Piece>(
  instance: Instance<unknown, Piece>,
  visible: boolean,
): InstanceFrame<Piece> {
  return {
    piece: instance.piece,
    slot: instance.slot,
    pose: instance.pose,
    layer: instance.layer,
    jitter: instance.shownJitter,
    visible,
  };
}

function isSameFrame(a: InstanceFrame | null, b: InstanceFrame): boolean {
  return (
    a !== null &&
    a.pose === b.pose &&
    a.layer === b.layer &&
    a.jitter === b.jitter &&
    a.visible === b.visible
  );
}

export function createInstancePool<
  Key extends string,
  Piece extends string,
  Event,
>({
  capacity,
  pieceOf,
  jitterSeed,
  onCues = () => undefined,
}: PoolConfig<Key, Piece, Event>): InstancePool<Key, Piece, Event> {
  const pools = new Map<Piece, Slots<Key, Piece>>(
    keysOf(capacity).map((piece) => [piece, { slots: [], freed: new Set() }]),
  );
  const byKey = new Map<Key, Instance<Key, Piece>>();
  const sounds = createSoundCues(onCues);
  let changed: Array<InstanceFrame<Piece>> = [];

  function slotsOf(piece: Piece): Slots<Key, Piece> {
    const pool = pools.get(piece);
    if (pool === undefined) {
      throw new Error(`The pool has no ${piece} slots`);
    }
    return pool;
  }

  function jitterAt(key: Key, event: Event | null): Jitter {
    const seed = jitterSeed(key, event);
    return seed === null ? NO_JITTER : jitterFrom(seed);
  }

  function* allInstances(): Generator<Instance<Key, Piece>> {
    for (const { slots } of pools.values()) {
      for (const instance of slots) {
        if (instance) {
          yield instance;
        }
      }
    }
  }

  function allocate(
    piece: Piece,
    key: Key | null,
    pose: Pose,
    layer: number,
    jitter: Jitter,
  ): Instance<Key, Piece> {
    const { slots, freed } = slotsOf(piece);
    let slot = slots.indexOf(null);
    if (slot === -1) {
      slot = slots.length;
    }
    if (slot >= capacity[piece]) {
      throw new Error(`All ${capacity[piece]} ${piece} slots are in use`);
    }
    const instance: Instance<Key, Piece> = {
      piece,
      slot,
      key,
      jitter,
      jitterIn: null,
      shownJitter: jitter,
      tracks: [],
      restPose: pose,
      restLayer: layer,
      pose,
      layer,
      visibleFrom: Number.NEGATIVE_INFINITY,
      freeAt: null,
      shown: null,
    };
    slots[slot] = instance;
    freed.delete(slot);
    if (key !== null) {
      byKey.set(key, instance);
    }
    return instance;
  }

  function free(instance: Instance<Key, Piece>): void {
    const { slots, freed } = slotsOf(instance.piece);
    slots[instance.slot] = null;
    freed.add(instance.slot);
    if (instance.key !== null && byKey.get(instance.key) === instance) {
      byKey.delete(instance.key);
    }
  }

  function addTrack(
    instance: Instance<Key, Piece>,
    move: Move<Key, Piece>,
    from: Pose,
    start: number,
  ): number {
    const last = instance.tracks.at(-1);
    const track: Track = {
      start: Math.max(start + move.delayMs, last ? last.end : start),
      from,
      segments: move.path(from),
      layerChange: move.layerChange,
    };
    const end = trackEnd(track);
    instance.tracks.push({ ...track, end });
    instance.restPose = finalPose(track);
    instance.restLayer = move.layer;
    for (const cue of move.cues ?? []) {
      sounds.add(cue, track.start);
    }
    return end;
  }

  function play(
    move: Move<Key, Piece>,
    event: Event | null,
    start: number,
  ): number {
    if (move.kind === "pass") {
      const instance = allocate(
        move.piece,
        null,
        move.from,
        move.layer,
        jitterFrom(hashSeed(move.seed)),
      );
      const end = addTrack(instance, move, move.from, start);
      instance.visibleFrom = instance.tracks[0]?.start ?? start;
      instance.freeAt = end;
      return end;
    }
    if (move.kind === "enter") {
      const instance = allocate(
        move.piece,
        move.key,
        move.from,
        move.layer,
        jitterAt(move.key, event),
      );
      const end = addTrack(instance, move, move.from, start);
      const trackStart = instance.tracks[0]?.start ?? start;
      instance.visibleFrom = trackStart;
      if (move.jitterIn !== null) {
        const jitterStart = trackStart + move.jitterIn.atMs;
        instance.jitterIn = {
          start: jitterStart,
          end: jitterStart + move.jitterIn.durationMs,
          easing: move.jitterIn.easing,
        };
        instance.shownJitter = NO_JITTER;
      }
      return end;
    }
    const instance = byKey.get(move.key);
    if (instance === undefined) {
      throw new Error(`Nothing rests at ${move.key}`);
    }
    const end = addTrack(instance, move, instance.restPose, start);
    if (move.kind === "leave") {
      byKey.delete(move.key);
      instance.key = null;
      instance.freeAt = end;
    }
    return end;
  }

  function advanceJitter(instance: Instance<Key, Piece>, now: number): void {
    const ramp = instance.jitterIn;
    if (ramp === null || now <= ramp.start) {
      return;
    }
    if (now >= ramp.end) {
      instance.jitterIn = null;
      instance.shownJitter = instance.jitter;
      return;
    }
    const progress = (now - ramp.start) / (ramp.end - ramp.start);
    instance.shownJitter = scaledJitter(instance.jitter, ramp.easing(progress));
  }

  function advanceInstance(instance: Instance<Key, Piece>, now: number): void {
    if (instance.freeAt !== null && now >= instance.freeAt) {
      free(instance);
      return;
    }
    let track = instance.tracks[0];
    while (track && track.end <= now) {
      instance.pose = finalPose(track);
      if (track.layerChange) {
        instance.layer = track.layerChange.layer;
      }
      instance.tracks.shift();
      track = instance.tracks[0];
    }
    if (track && track.start <= now) {
      instance.pose = samplePose(track, now);
      if (track.layerChange && now >= track.start + track.layerChange.atMs) {
        instance.layer = track.layerChange.layer;
      }
    }
    if (instance.jitterIn === null) {
      const share = track ? sampleJitterShare(track, now) : 1;
      instance.shownJitter =
        share === 1 ? instance.jitter : scaledJitter(instance.jitter, share);
    }
    advanceJitter(instance, now);
    const frame = frameOf(instance, now >= instance.visibleFrom);
    if (!isSameFrame(instance.shown, frame)) {
      instance.shown = frame;
      changed.push(frame);
    }
  }

  return {
    rest(key, { pose, layer }) {
      allocate(pieceOf(key), key, pose, layer, jitterAt(key, null));
    },

    play,

    restingTargets: () =>
      new Map(
        [...byKey].map(([key, instance]) => [
          key,
          { pose: instance.restPose, layer: instance.restLayer },
        ]),
      ),

    rename(pairs) {
      for (const [from, to] of pairs) {
        const instance = byKey.get(from);
        if (instance) {
          byKey.delete(from);
          instance.key = to;
          byKey.set(to, instance);
        }
      }
    },

    clear() {
      for (const instance of allInstances()) {
        free(instance);
      }
      byKey.clear();
      sounds.clear();
    },

    landAll() {
      for (const instance of allInstances()) {
        if (instance.freeAt !== null) {
          free(instance);
          continue;
        }
        instance.tracks.length = 0;
        instance.pose = instance.restPose;
        instance.layer = instance.restLayer;
        instance.jitterIn = null;
        instance.shownJitter = instance.jitter;
        instance.visibleFrom = Number.NEGATIVE_INFINITY;
      }
      sounds.clear();
    },

    playWithoutMotion: (now) => sounds.playWithoutMotion(now),

    advance(now) {
      changed = [];
      for (const instance of allInstances()) {
        advanceInstance(instance, now);
      }
      for (const [piece, { freed }] of pools) {
        for (const slot of freed) {
          changed.push({
            piece,
            slot,
            pose: HIDDEN_POSE,
            layer: 0,
            jitter: NO_JITTER,
            visible: false,
          });
        }
        freed.clear();
      }
      sounds.advance(now);
    },

    isMoving: () =>
      [...allInstances()].some(
        (instance) =>
          instance.tracks.length > 0 ||
          instance.freeAt !== null ||
          instance.jitterIn !== null,
      ),

    changedInstances: () => changed,

    slotCount(piece) {
      const { slots } = slotsOf(piece);
      let count = slots.length;
      while (count > 0 && slots[count - 1] === null) {
        count -= 1;
      }
      return count;
    },

    frameFor(key) {
      const instance = byKey.get(key);
      return instance && frameOf(instance, instance.shown?.visible ?? false);
    },

    redrawAll() {
      for (const { slots, freed } of pools.values()) {
        for (const [slot, instance] of slots.entries()) {
          if (instance) {
            instance.shown = null;
          } else {
            freed.add(slot);
          }
        }
      }
    },

    at: (key) => byKey.get(key),

    lend(piece, pose, layer) {
      const instance = allocate(piece, null, pose, layer, NO_JITTER);
      instance.visibleFrom = Number.POSITIVE_INFINITY;
      instance.freeAt = Number.POSITIVE_INFINITY;
      return instance;
    },

    showAt(instance: Instance<Key, Piece>, pose: Pose | undefined) {
      instance.pose = pose ?? instance.pose;
      instance.visibleFrom =
        pose === undefined
          ? Number.POSITIVE_INFINITY
          : Number.NEGATIVE_INFINITY;
    },

    putBack(instance: Instance<Key, Piece>) {
      instance.pose = instance.restPose;
      instance.visibleFrom = Number.NEGATIVE_INFINITY;
    },

    free,
  };
}
