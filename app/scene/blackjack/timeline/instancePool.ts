import type { ClientEvent } from "@aceface/engine/blackjack";

import { CHIP_CAPACITY } from "@/scene/blackjack/pieces/chipStack";
import { pieceOf, SHOE_POSE } from "@/scene/blackjack/pieces/layout";
import type {
  Piece,
  PieceKey,
  PieceTarget,
} from "@/scene/blackjack/pieces/layout";
import {
  JITTER_OFFSET,
  JITTER_YAW,
  NO_JITTER,
} from "@/scene/blackjack/pieces/pose";
import type { Jitter, Pose } from "@/scene/blackjack/pieces/pose";
import type { Move } from "@/scene/blackjack/timeline/moves";
import { hashSeed, seededRandom } from "@/scene/blackjack/timeline/random";
import type { Easing, Track } from "@/scene/blackjack/timeline/tracks";
import {
  finalPose,
  sampleJitterShare,
  samplePose,
  trackEnd,
} from "@/scene/blackjack/timeline/tracks";
import { BACK_LAYER, CARD_CAPACITY } from "@/scene/common/meshes/cards";

/** The most of each piece the meshes can draw at once. */
const CAPACITY: Readonly<Record<Piece, number>> = {
  card: CARD_CAPACITY,
  chip: CHIP_CAPACITY,
};

/** What the card or chip layer draws in one of its slots. */
export type InstanceFrame = {
  readonly piece: Piece;
  readonly slot: number;
  readonly pose: Pose;
  readonly layer: number;
  readonly jitter: Jitter;
  readonly visible: boolean;
};

/** A track with its end worked out once, since every frame asks for it. */
type PlayingTrack = Track & { readonly end: number };

type Instance = {
  readonly piece: Piece;
  readonly slot: number;
  key: PieceKey | null;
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
  shown: InstanceFrame | null;
};

/** A card or chip drawn on the table. Only the pool writes its fields. */
export type PooledInstance = Readonly<Instance>;

export type InstancePool = {
  /** Lays a piece at rest at a key. */
  rest(key: PieceKey, target: PieceTarget): void;
  /** Starts a move, after any its piece still has to play, and returns when it ends. `event` is null for a move no event makes. */
  play(move: Move, event: ClientEvent | null, start: number): number;
  /** Where every piece with a key ends up once its moves have played. */
  restingTargets(): Map<PieceKey, PieceTarget>;
  rename(pairs: ReadonlyArray<readonly [PieceKey, PieceKey]>): void;
  /** Takes every piece off the table. */
  clear(): void;
  /** Every track jumps to its end. */
  landAll(): void;
  /** Moves everything to `now`. */
  advance(now: number): void;
  isMoving(): boolean;
  /** The slots, cards' and chips', whose frame changed in the last advance. */
  changedInstances(): ReadonlyArray<InstanceFrame>;
  /** One past the highest slot in use among the piece's slots. */
  slotCount(piece: Piece): number;
  /** The piece resting at a key, or moving to it. */
  frameFor(key: PieceKey): InstanceFrame | undefined;
  /** The next advance reports every slot, empty ones included. */
  redrawAll(): void;
  at(key: PieceKey): PooledInstance | undefined;
  /** A card with no key, out of sight until it's shown somewhere and held until it's freed. */
  lendCard(): PooledInstance;
  /** Puts an instance at a pose, or out of sight without one. */
  showAt(instance: PooledInstance, pose: Pose | undefined): void;
  /** Shows an instance where it rests again. */
  putBack(instance: PooledInstance): void;
  free(instance: PooledInstance): void;
};

type Pool = {
  readonly slots: Array<Instance | null>;
  readonly freed: Set<number>;
};

const PIECES: ReadonlyArray<Piece> = ["card", "chip"];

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

function frameOf(instance: Instance, visible: boolean): InstanceFrame {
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

export function createInstancePool(): InstancePool {
  const pools: Readonly<Record<Piece, Pool>> = {
    card: { slots: [], freed: new Set() },
    chip: { slots: [], freed: new Set() },
  };
  const byKey = new Map<PieceKey, Instance>();
  let changed: Array<InstanceFrame> = [];

  function* allInstances(): Generator<Instance> {
    for (const piece of PIECES) {
      for (const instance of pools[piece].slots) {
        if (instance) {
          yield instance;
        }
      }
    }
  }

  function allocate(
    piece: Piece,
    key: PieceKey | null,
    pose: Pose,
    layer: number,
    jitter: Jitter,
  ): Instance {
    const { slots, freed } = pools[piece];
    let slot = slots.indexOf(null);
    if (slot === -1) {
      slot = slots.length;
    }
    if (slot >= CAPACITY[piece]) {
      throw new Error(`All ${CAPACITY[piece]} ${piece} slots are in use`);
    }
    const instance: Instance = {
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

  function free(instance: Instance): void {
    const { slots, freed } = pools[instance.piece];
    slots[instance.slot] = null;
    freed.add(instance.slot);
    if (instance.key !== null && byKey.get(instance.key) === instance) {
      byKey.delete(instance.key);
    }
  }

  function addTrack(
    instance: Instance,
    move: Move,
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
    return end;
  }

  function play(move: Move, event: ClientEvent | null, start: number): number {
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
      const seed = event?.type === "cardDealt" ? event.seq : hashSeed(move.key);
      const instance = allocate(
        move.piece,
        move.key,
        move.from,
        move.layer,
        move.key === "shoe" ? NO_JITTER : jitterFrom(seed),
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

  function advanceJitter(instance: Instance, now: number): void {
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

  function advanceInstance(instance: Instance, now: number): void {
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
      allocate(
        pieceOf(key),
        key,
        pose,
        layer,
        key === "shoe" ? NO_JITTER : jitterFrom(hashSeed(key)),
      );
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
    },

    advance(now) {
      changed = [];
      for (const instance of allInstances()) {
        advanceInstance(instance, now);
      }
      for (const piece of PIECES) {
        const { freed } = pools[piece];
        for (const slot of freed) {
          changed.push({
            piece,
            slot,
            pose: SHOE_POSE,
            layer: 0,
            jitter: NO_JITTER,
            visible: false,
          });
        }
        freed.clear();
      }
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
      const { slots } = pools[piece];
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
      for (const { slots, freed } of Object.values(pools)) {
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

    lendCard() {
      const card = allocate("card", null, SHOE_POSE, BACK_LAYER, NO_JITTER);
      card.visibleFrom = Number.POSITIVE_INFINITY;
      card.freeAt = Number.POSITIVE_INFINITY;
      return card;
    },

    showAt(instance: Instance, pose: Pose | undefined) {
      instance.pose = pose ?? instance.pose;
      instance.visibleFrom =
        pose === undefined
          ? Number.POSITIVE_INFINITY
          : Number.NEGATIVE_INFINITY;
    },

    putBack(instance: Instance) {
      instance.pose = instance.restPose;
      instance.visibleFrom = Number.NEGATIVE_INFINITY;
    },

    free,
  };
}
