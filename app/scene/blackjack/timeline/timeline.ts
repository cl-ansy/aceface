import { applyClientEvent, publicView } from "@game/blackjack/project";
import type { PublicView } from "@game/blackjack/project";
import type { ClientEvent } from "@game/blackjack/view";

import type { TableMessage } from "@/connection/TableConnection";
import { cardLayout, SHOE_POSE } from "@/scene/blackjack/layout";
import type { CardKey, CardTarget } from "@/scene/blackjack/layout";
import type { Pose } from "@/scene/blackjack/pose";
import {
  choreograph,
  renamedKeys,
} from "@/scene/blackjack/timeline/choreography";
import type { CardMove } from "@/scene/blackjack/timeline/choreography";
import { hashSeed, seededRandom } from "@/scene/blackjack/timeline/random";
import {
  DEAL_STAGGER_MS,
  MAX_BACKLOG_MS,
} from "@/scene/blackjack/timeline/timing";
import type { Track } from "@/scene/blackjack/timeline/tracks";
import {
  finalPose,
  samplePose,
  trackEnd,
} from "@/scene/blackjack/timeline/tracks";

/** A small, fixed offset per card so a hand doesn't look machine-placed. */
export type Jitter = {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
};

const JITTER_OFFSET = 0.02;
const JITTER_YAW = 0.04;

/** What the card layer draws in one slot. */
export type InstanceFrame = {
  readonly slot: number;
  readonly pose: Pose;
  readonly layer: number;
  readonly jitter: Jitter;
  readonly visible: boolean;
};

/** An event the scene has finished showing, with the view it left. */
export type LandedEvent = {
  readonly event: ClientEvent;
  readonly view: PublicView;
};

/** Hears the displayed view each time it changes, with the events that landed to change it, in order. */
export type DisplayedListener = (
  view: PublicView,
  landed: ReadonlyArray<LandedEvent>,
) => void;

/** Why the table skips its motion: a hidden tab, or a player who prefers less motion. */
export type InstantReason = "hidden" | "reducedMotion";

export type Timeline = {
  /** Takes every message the table connection sends, in order. */
  receive(message: TableMessage, now: number): void;
  /** Moves everything to `now`. True while anything is still moving or queued. */
  advance(now: number): boolean;
  /** The slots whose frame changed in the last advance. */
  changedInstances(): ReadonlyArray<InstanceFrame>;
  /** One past the highest slot in use. */
  slotCount(): number;
  /** The card resting at a key, or flying to it. */
  frameFor(key: CardKey): InstanceFrame | undefined;
  /** The view as of the last event that has finished playing. */
  displayed(): PublicView | null;
  displayedSeq(): number;
  /** Called whenever the displayed view changes. */
  subscribe(listener: DisplayedListener): () => void;
  /** While any reason holds, every update lands at once. Turning one on lands what's queued. */
  setInstant(reason: InstantReason, on: boolean): void;
  isInstant(): boolean;
  /** The next advance reports every slot, empty ones included, for a fresh mesh. */
  redrawAll(): void;
};

type Instance = {
  readonly slot: number;
  key: CardKey | null;
  readonly jitter: Jitter;
  readonly tracks: Array<Track>;
  /** Where the instance ends up once its tracks have played. */
  restPose: Pose;
  restLayer: number;
  pose: Pose;
  layer: number;
  visibleFrom: number;
  freeAt: number | null;
  shown: InstanceFrame | null;
};

type QueuedEvent = {
  readonly event: ClientEvent;
  readonly end: number;
  view: PublicView;
};

type Scheduled = {
  readonly start: number;
  readonly end: number;
  readonly isDeal: boolean;
};

const NO_JITTER: Jitter = { x: 0, z: 0, yaw: 0 };

function jitterFrom(seed: number): Jitter {
  const random = seededRandom(seed);
  const spread = (size: number) => (random() * 2 - 1) * size;
  return {
    x: spread(JITTER_OFFSET),
    z: spread(JITTER_OFFSET),
    yaw: spread(JITTER_YAW),
  };
}

function frameOf(instance: Instance, visible: boolean): InstanceFrame {
  return {
    slot: instance.slot,
    pose: instance.pose,
    layer: instance.layer,
    jitter: instance.jitter,
    visible,
  };
}

function isSameFrame(a: InstanceFrame | null, b: InstanceFrame): boolean {
  return (
    a !== null &&
    a.pose === b.pose &&
    a.layer === b.layer &&
    a.visible === b.visible
  );
}

export function createTimeline({ onWake }: { onWake: () => void }): Timeline {
  const slots: Array<Instance | null> = [];
  const byKey = new Map<CardKey, Instance>();
  const freed = new Set<number>();
  const queue: Array<QueuedEvent> = [];
  const listeners = new Set<DisplayedListener>();
  let changed: Array<InstanceFrame> = [];
  let lastScheduled: Scheduled | null = null;
  let latest: PublicView | null = null;
  let displayedView: PublicView | null = null;
  const instantReasons = new Set<InstantReason>();

  function notify(landed: ReadonlyArray<QueuedEvent> = []): void {
    if (displayedView !== null) {
      const events = landed.map(({ event, view }) => ({ event, view }));
      for (const listener of listeners) {
        listener(displayedView, events);
      }
    }
  }

  function allocate(
    key: CardKey,
    pose: Pose,
    layer: number,
    jitter: Jitter,
  ): Instance {
    let slot = slots.indexOf(null);
    if (slot === -1) {
      slot = slots.length;
    }
    const instance: Instance = {
      slot,
      key,
      jitter,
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
    byKey.set(key, instance);
    return instance;
  }

  function free(instance: Instance): void {
    slots[instance.slot] = null;
    freed.add(instance.slot);
    if (instance.key !== null && byKey.get(instance.key) === instance) {
      byKey.delete(instance.key);
    }
  }

  function resync(view: PublicView): void {
    for (const instance of slots) {
      if (instance) {
        free(instance);
      }
    }
    byKey.clear();
    queue.length = 0;
    lastScheduled = null;
    for (const [key, { pose, layer }] of cardLayout(view)) {
      allocate(
        key,
        pose,
        layer,
        key === "shoe" ? NO_JITTER : jitterFrom(hashSeed(key)),
      );
    }
    latest = view;
    displayedView = view;
    notify();
  }

  function restingTargets(): Map<CardKey, CardTarget> {
    return new Map(
      [...byKey].map(([key, instance]) => [
        key,
        { pose: instance.restPose, layer: instance.restLayer },
      ]),
    );
  }

  function renameKeys(event: ClientEvent): void {
    for (const [from, to] of renamedKeys(event)) {
      const instance = byKey.get(from);
      if (instance) {
        byKey.delete(from);
        instance.key = to;
        byKey.set(to, instance);
      }
    }
  }

  function addTrack(
    instance: Instance,
    move: CardMove,
    from: Pose,
    start: number,
  ): number {
    const lastEnd = instance.tracks.at(-1);
    const track: Track = {
      start: Math.max(
        start + move.delayMs,
        lastEnd ? trackEnd(lastEnd) : start,
      ),
      from,
      segments: move.path(from),
      layerChange: move.layerChange,
    };
    instance.tracks.push(track);
    instance.restPose = finalPose(track);
    instance.restLayer = move.layer;
    return trackEnd(track);
  }

  function play(move: CardMove, event: ClientEvent, start: number): number {
    if (move.kind === "enter") {
      const seed = event.type === "cardDealt" ? event.seq : hashSeed(move.key);
      const instance = allocate(
        move.key,
        move.from,
        move.layer,
        move.key === "shoe" ? NO_JITTER : jitterFrom(seed),
      );
      const end = addTrack(instance, move, move.from, start);
      instance.visibleFrom = instance.tracks[0]?.start ?? start;
      return end;
    }
    const instance = byKey.get(move.key);
    if (instance === undefined) {
      throw new Error(`No card rests at ${move.key}`);
    }
    const end = addTrack(instance, move, instance.restPose, start);
    if (move.kind === "leave") {
      byKey.delete(move.key);
      instance.key = null;
      instance.freeAt = end;
    }
    return end;
  }

  /** Every track jumps to its end and the displayed view catches up. */
  function landAll(): void {
    for (const instance of slots) {
      if (instance === null) {
        continue;
      }
      if (instance.freeAt !== null) {
        free(instance);
        continue;
      }
      instance.tracks.length = 0;
      instance.pose = instance.restPose;
      instance.layer = instance.restLayer;
      instance.visibleFrom = Number.NEGATIVE_INFINITY;
    }
    const landed = queue.splice(0);
    lastScheduled = null;
    const last = landed.at(-1);
    if (last) {
      displayedView = last.view;
      notify(landed);
    }
  }

  function startOf(event: ClientEvent, now: number): number {
    if (lastScheduled === null) {
      return now;
    }
    const isDeal = event.type === "cardDealt";
    const after =
      isDeal && lastScheduled.isDeal
        ? lastScheduled.start + DEAL_STAGGER_MS
        : lastScheduled.end;
    return Math.max(now, after);
  }

  function schedule(event: ClientEvent, view: PublicView, now: number): void {
    const start = startOf(event, now);
    renameKeys(event);
    const { moves, holdMs } = choreograph(
      event,
      restingTargets(),
      cardLayout(view),
    );
    let end = start + holdMs;
    for (const move of moves) {
      end = Math.max(end, play(move, event, start));
    }
    lastScheduled = { start, end, isDeal: event.type === "cardDealt" };
    queue.push({ event, end, view });
  }

  function receiveUpdate(
    view: PublicView,
    events: ReadonlyArray<ClientEvent>,
    now: number,
  ): void {
    if (latest === null) {
      resync(view);
      return;
    }
    const first = events[0];
    if (first === undefined) {
      // An action that emits nothing, such as an insurance answer.
      if (view.seq !== latest.seq) {
        resync(view);
        return;
      }
      latest = view;
      const last = queue.at(-1);
      if (last) {
        last.view = view;
      } else {
        displayedView = view;
        notify();
      }
      return;
    }
    if (first.seq !== latest.seq + 1) {
      resync(view);
      return;
    }
    // A backlog this long means the player has been away or the table is
    // racing ahead: land it, so the newest action still animates.
    if (lastScheduled !== null && lastScheduled.end - now > MAX_BACKLOG_MS) {
      landAll();
    }
    let before = latest;
    events.forEach((event, index) => {
      // The last event's view is the reducer's own, which also carries what
      // no event does, such as insurance answers.
      const after =
        index === events.length - 1 ? view : applyClientEvent(before, event);
      schedule(event, after, now);
      before = after;
    });
    latest = view;
  }

  function advanceInstance(instance: Instance, now: number): void {
    if (instance.freeAt !== null && now >= instance.freeAt) {
      free(instance);
      return;
    }
    let track = instance.tracks[0];
    while (track && trackEnd(track) <= now) {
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
    const frame = frameOf(instance, now >= instance.visibleFrom);
    if (!isSameFrame(instance.shown, frame)) {
      instance.shown = frame;
      changed.push(frame);
    }
  }

  return {
    receive(message, now) {
      const view = publicView(message.view);
      if (message.kind === "snapshot") {
        resync(view);
      } else {
        receiveUpdate(view, message.events, now);
      }
      if (instantReasons.size > 0) {
        landAll();
      }
      onWake();
    },

    advance(now) {
      changed = [];
      for (const instance of slots) {
        if (instance) {
          advanceInstance(instance, now);
        }
      }
      for (const slot of freed) {
        changed.push({
          slot,
          pose: SHOE_POSE,
          layer: 0,
          jitter: NO_JITTER,
          visible: false,
        });
      }
      freed.clear();

      const landed: Array<QueuedEvent> = [];
      while (queue[0] && queue[0].end <= now) {
        landed.push(queue[0]);
        queue.shift();
      }
      const last = landed.at(-1);
      if (last) {
        displayedView = last.view;
        notify(landed);
      }
      return (
        queue.length > 0 ||
        slots.some(
          (instance) =>
            instance !== null &&
            (instance.tracks.length > 0 || instance.freeAt !== null),
        )
      );
    },

    changedInstances: () => changed,

    slotCount() {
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

    displayed: () => displayedView,

    displayedSeq: () => displayedView?.seq ?? 0,

    setInstant(reason, on) {
      if (on) {
        instantReasons.add(reason);
        landAll();
        onWake();
      } else {
        instantReasons.delete(reason);
      }
    },

    isInstant: () => instantReasons.size > 0,

    redrawAll() {
      for (const [slot, instance] of slots.entries()) {
        if (instance) {
          instance.shown = null;
        } else {
          freed.add(slot);
        }
      }
      onWake();
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
