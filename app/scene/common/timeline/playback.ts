import type {
  InstanceFrame,
  InstancePool,
} from "@/scene/common/timeline/instancePool";

/** What a table connection sends that carries the table's view. */
export type PlaybackMessage<View, Event> =
  | { readonly kind: "snapshot"; readonly view: View }
  | {
      readonly kind: "update";
      readonly view: View;
      readonly events: ReadonlyArray<Event>;
    };

/** An event the scene has finished showing, with the view it left. */
export type LandedEvent<PublicView, Event> = {
  readonly event: Event;
  readonly view: PublicView;
};

/** Hears the displayed view each time it changes, with the events that landed to change it, in order. */
export type DisplayedListener<PublicView, Event> = (
  view: PublicView,
  landed: ReadonlyArray<LandedEvent<PublicView, Event>>,
) => void;

/** Why the table skips its motion: a hidden tab, a player who prefers less motion, or a scene that isn't there to advance it. */
export type InstantReason = "hidden" | "reducedMotion" | "noScene";

export type Playback<Key, Piece, View, PublicView, Event> = {
  /**
   * Takes every snapshot and update the table connection sends, in order.
   * `clockNow` is `now` by the table's clock, when that's another one.
   */
  receive(
    message: PlaybackMessage<View, Event>,
    now: number,
    clockNow?: number,
  ): void;
  /** Moves everything to `now`. True while anything is still moving or queued. */
  advance(now: number): boolean;
  /** The slots, every piece's, whose frame changed in the last advance. */
  changedInstances(): ReadonlyArray<InstanceFrame<Piece>>;
  /** One past the highest slot in use among the piece's slots. */
  slotCount(piece: Piece): number;
  /** The piece resting at a key, or moving to it. */
  frameFor(key: Key): InstanceFrame<Piece> | undefined;
  /** The view as of the last event that has finished playing, as the scene shows it. */
  displayed(): PublicView | null;
  displayedSeq(): number;
  /** Called whenever the displayed view changes. */
  subscribe(listener: DisplayedListener<PublicView, Event>): () => void;
  /** While any reason holds, every update lands at once. Turning one on lands what's queued. */
  setInstant(reason: InstantReason, on: boolean, now: number): void;
  isInstant(): boolean;
  /** The next advance reports every slot, empty ones included, for a fresh mesh. */
  redrawAll(): void;
  /** Ends what would still run once the table is left. */
  close(): void;
};

/** An event waiting to land, and when it will have. */
export type QueuedEvent<Event> = {
  readonly event: Event;
  readonly end: number;
};

export type ScheduledEvents<Event> = {
  /** The last event scheduled, null when nothing has been since everything last landed. */
  readonly last: {
    readonly event: Event;
    readonly start: number;
    /**
     * When everything scheduled so far has played. A staggered event can end
     * before an earlier one does, such as a loss settling after a longer win.
     */
    readonly end: number;
  } | null;
  readonly queued: ReadonlyArray<QueuedEvent<Event>>;
};

/** How one game's events move its pieces. */
export type GameMotion<View, PublicView, Event> = {
  publicView(view: View): PublicView;
  applyClientEvent(view: PublicView, event: Event): PublicView;
  /** Lays every piece at rest for a view. The pool is empty. */
  rest(view: PublicView, now: number): void;
  startOf(event: Event, scheduled: ScheduledEvents<Event>, now: number): number;
  /** Starts the event's moves and says when it has landed. */
  play(
    event: Event,
    before: PublicView,
    after: PublicView,
    start: number,
    now: number,
  ): number;
  /** Moves what the pool doesn't, before events land. */
  advance(now: number): void;
  /** Plays the sounds heard without motion of what the pool doesn't move, before an update lands at once. */
  playWithoutMotion?(now: number): void;
  /** Ends what the pool doesn't move, before a landing or a resync. */
  stop(): void;
  /** The view as the scene shows it. Left out when that's the table's own. */
  shown?(view: PublicView): PublicView;
  /** After an advance has landed its events. */
  landed?(now: number): void;
  /** Ends the motion's own timers. `stop` can't, since a landing or a resync keeps them. */
  close?(): void;
};

/** What a game's motion can ask of the playback it's part of. */
export type PlaybackControls<PublicView, Event> = {
  /** The table's view, as of the last message. */
  latest(): PublicView | null;
  displayed(): PublicView | null;
  queued(): ReadonlyArray<QueuedEvent<Event>>;
  /** Whether `reshow` lands everything at once: in instant mode, and until a frame has shown the table. An update that comes before that frame is still queued. */
  skipsMotion(): boolean;
  /** A time on the table's clock, such as when a round ended, by the timeline's own, which `now` is on. */
  timelineTime(at: number): number;
  /** Asks for a frame. */
  wake(): void;
  /** Puts the queued and displayed views through `shown` again, once what it answers has changed. */
  reshow(): void;
};

/**
 * Plays a table's messages one event at a time, so the view the scene shows
 * keeps up with what has landed on the table. It knows no game: `motion` says
 * how each event moves the pieces in `pool`.
 */
export function createPlayback<
  Key,
  Piece,
  View,
  PublicView extends { readonly seq: number },
  Event extends { readonly seq: number },
>({
  pool,
  motion: createMotion,
  maxBacklogMs,
  onWake,
  onError = (error) => reportError(error),
}: {
  pool: InstancePool<Key, Piece, Event>;
  motion: (
    controls: PlaybackControls<PublicView, Event>,
  ) => GameMotion<View, PublicView, Event>;
  /** Queued time from earlier updates before they all land at once. */
  maxBacklogMs: number;
  onWake: () => void;
  /** Hears an update that couldn't be played. It lands the update's view instead. */
  onError?: (error: unknown) => void;
}): Playback<Key, Piece, View, PublicView, Event> {
  type Queued = QueuedEvent<Event> & { view: PublicView };

  const queue: Array<Queued> = [];
  const listeners = new Set<DisplayedListener<PublicView, Event>>();
  let lastScheduled: ScheduledEvents<Event>["last"] = null;
  let latest: PublicView | null = null;
  let displayedView: PublicView | null = null;
  const instantReasons = new Set<InstantReason>();
  let hasShownTable = false;
  let clockAheadMs = 0;

  const motion = createMotion({
    latest: () => latest,
    displayed: () => displayedView,
    queued: () => queue,
    skipsMotion,
    timelineTime: (at) => at - clockAheadMs,
    wake: onWake,
    reshow,
  });

  function skipsMotion(): boolean {
    return instantReasons.size > 0 || !hasShownTable;
  }

  function isOnlyReducedMotion(): boolean {
    return instantReasons.size === 1 && instantReasons.has("reducedMotion");
  }

  function shown(view: PublicView): PublicView {
    return motion.shown?.(view) ?? view;
  }

  function notify(landed: ReadonlyArray<Queued> = []): void {
    if (displayedView !== null) {
      const events = landed.map(({ event, view }) => ({ event, view }));
      for (const listener of listeners) {
        listener(displayedView, events);
      }
    }
  }

  function reshow(): void {
    for (const queued of queue) {
      queued.view = shown(queued.view);
    }
    if (displayedView !== null) {
      displayedView = shown(displayedView);
    }
    notify();
    if (skipsMotion()) {
      landAll();
    }
  }

  function resync(view: PublicView, now: number): void {
    motion.stop();
    pool.clear();
    queue.length = 0;
    lastScheduled = null;
    motion.rest(view, now);
    latest = view;
    displayedView = shown(view);
    notify();
  }

  /** Every track jumps to its end and the displayed view catches up. */
  function landAll(): void {
    motion.stop();
    pool.landAll();
    const landed = queue.splice(0);
    lastScheduled = null;
    const last = landed.at(-1);
    if (last) {
      displayedView = last.view;
      notify(landed);
    }
  }

  function schedule(
    event: Event,
    before: PublicView,
    after: PublicView,
    now: number,
  ): void {
    const start = motion.startOf(
      event,
      { last: lastScheduled, queued: queue },
      now,
    );
    const end = motion.play(event, before, after, start, now);
    lastScheduled = {
      event,
      start,
      end: Math.max(end, lastScheduled?.end ?? end),
    };
    queue.push({ event, end, view: shown(after) });
  }

  function receiveUpdate(
    view: PublicView,
    events: ReadonlyArray<Event>,
    now: number,
  ): void {
    if (latest === null) {
      resync(view, now);
      return;
    }
    const first = events[0];
    if (first === undefined) {
      // An action that emits nothing, such as an insurance answer.
      if (view.seq !== latest.seq) {
        resync(view, now);
        return;
      }
      latest = view;
      const last = queue.at(-1);
      if (last) {
        last.view = shown(view);
      } else {
        displayedView = shown(view);
        notify();
      }
      return;
    }
    if (first.seq !== latest.seq + 1) {
      resync(view, now);
      return;
    }
    // A backlog this long means the player has been away or the table is
    // racing ahead: land it, so the newest action still animates.
    if (lastScheduled !== null && lastScheduled.end - now > maxBacklogMs) {
      landAll();
    }
    let before = latest;
    events.forEach((event, index) => {
      // The last event's view is the reducer's own, which also carries what
      // no event does, such as insurance answers.
      const after =
        index === events.length - 1
          ? view
          : motion.applyClientEvent(before, event);
      schedule(event, before, after, now);
      before = after;
    });
    latest = view;
  }

  return {
    receive(message, now, clockNow = now) {
      clockAheadMs = clockNow - now;
      const view = motion.publicView(message.view);
      if (message.kind === "snapshot") {
        resync(view, now);
      } else {
        try {
          receiveUpdate(view, message.events, now);
        } catch (error) {
          // Half-played, the update would leave the display behind the
          // table for good, and nothing would be offered to act on.
          resync(view, now);
          onError(error);
        }
      }
      if (isOnlyReducedMotion()) {
        pool.playWithoutMotion(now);
        motion.playWithoutMotion?.(now);
      }
      if (instantReasons.size > 0) {
        landAll();
      }
      onWake();
    },

    advance(now) {
      motion.advance(now);
      hasShownTable ||= latest !== null;
      pool.advance(now);

      const landed: Array<Queued> = [];
      while (queue[0] && queue[0].end <= now) {
        landed.push(queue[0]);
        queue.shift();
      }
      const last = landed.at(-1);
      if (last) {
        displayedView = last.view;
        notify(landed);
      }
      motion.landed?.(now);
      return queue.length > 0 || pool.isMoving();
    },

    changedInstances: () => pool.changedInstances(),

    slotCount: (piece) => pool.slotCount(piece),

    frameFor: (key) => pool.frameFor(key),

    displayed: () => displayedView,

    displayedSeq: () => displayedView?.seq ?? 0,

    setInstant(reason, on, now) {
      if (on) {
        instantReasons.add(reason);
        landAll();
      } else {
        // A tab the browser froze ran no timers.
        motion.advance(now);
        instantReasons.delete(reason);
      }
      onWake();
    },

    isInstant: () => instantReasons.size > 0,

    redrawAll() {
      pool.redrawAll();
      onWake();
    },

    close: () => motion.close?.(),

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
