import { applyClientEvent, publicView } from "@aceface/engine/blackjack";
import type {
  PublicView,
  RoundSummary,
  SeatNumber,
  ClientEvent,
} from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { CHIP_CAPACITY } from "@/scene/blackjack/chips";
import {
  cardLayout,
  pieceOf,
  SHOE_POSE,
  tableLayout,
} from "@/scene/blackjack/layout";
import type { Piece, PieceKey, PieceTarget } from "@/scene/blackjack/layout";
import { JITTER_OFFSET, JITTER_YAW, NO_JITTER } from "@/scene/blackjack/pose";
import { startingPurses } from "@/scene/blackjack/purse";
import type { Purse } from "@/scene/blackjack/purse";
import type { Jitter, Pose } from "@/scene/blackjack/pose";
import { shoeCounts } from "@/scene/blackjack/shoeStackBody";
import { isSameSummary } from "@/scene/blackjack/roundSummary";
import { cardLeaveMoves } from "@/scene/blackjack/timeline/cardMoves";
import {
  choreograph,
  renamedKeys,
} from "@/scene/blackjack/timeline/choreography";
import type { Move } from "@/scene/blackjack/timeline/moves";
import { layoutAfter } from "@/scene/blackjack/timeline/purseSteps";
import { hashSeed, seededRandom } from "@/scene/blackjack/timeline/random";
import {
  SHUFFLE_CARDS,
  shuffleFrame,
  shuffleLength,
} from "@/scene/blackjack/timeline/shuffle";
import type {
  ShuffleFrame,
  ShufflePlan,
} from "@/scene/blackjack/timeline/shuffle";
import {
  DEAL_STAGGER_MS,
  MAX_BACKLOG_MS,
  MID_ROUND_SHUFFLE_MS,
  RESULTS_HOLD_MS,
  SETTLE_STAGGER_MS,
} from "@/scene/blackjack/timeline/timing";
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
type InstantReason = "hidden" | "reducedMotion";

export type Timeline = {
  /** Takes every snapshot and update the table connection sends, in order. */
  receive(message: TableMessage, now: number): void;
  /** Moves everything to `now`. True while anything is still moving or queued. */
  advance(now: number): boolean;
  /** The slots, cards' and chips', whose frame changed in the last advance. */
  changedInstances(): ReadonlyArray<InstanceFrame>;
  /** One past the highest slot in use among the piece's slots. */
  slotCount(piece: Piece): number;
  /** The piece resting at a key, or moving to it. */
  frameFor(key: PieceKey): InstanceFrame | undefined;
  /** The view as of the last event that has finished playing, without its last round once that's cleared. */
  displayed(): PublicView | null;
  displayedSeq(): number;
  /** The shoe's cards as a shuffle has them now, or null while they stand in the shoe. */
  shuffle(): ShuffleFrame | null;
  /** Called whenever the displayed view changes. */
  subscribe(listener: DisplayedListener): () => void;
  /** While any reason holds, every update lands at once. Turning one on lands what's queued. */
  setInstant(reason: InstantReason, on: boolean, now: number): void;
  isInstant(): boolean;
  /** The next advance reports every slot, empty ones included, for a fresh mesh. */
  redrawAll(): void;
};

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

/** The last event scheduled. */
type Scheduled = {
  readonly start: number;
  /**
   * When everything scheduled so far has played. A staggered event can end
   * before an earlier one does, such as a loss settling after a longer win.
   */
  readonly end: number;
  readonly type: ClientEvent["type"];
};

/** The round that has ended and lies on the table, or lay there until it was cleared. */
type FinishedRound = {
  readonly summary: RoundSummary;
  /** When its cards leave, null once they have. */
  readonly clearAt: number | null;
};

/** A shuffle playing or about to. */
type Shuffle = {
  readonly plan: ShufflePlan;
  /** The shoe's front card, and the others the shuffle draws. */
  readonly front: Instance | undefined;
  readonly cards: ReadonlyArray<Instance>;
  /** It has played `playedMs` of its own time at `from`, and plays the rest by `end`. */
  from: number;
  playedMs: number;
  end: number;
  frame: ShuffleFrame | null;
};

type Pool = {
  readonly slots: Array<Instance | null>;
  readonly freed: Set<number>;
};

const PIECES: ReadonlyArray<Piece> = ["card", "chip"];

/** Event types that follow one another a stagger apart instead of waiting for the one before to end. */
const STAGGERS: Partial<Record<ClientEvent["type"], number>> = {
  cardDealt: DEAL_STAGGER_MS,
  handSettled: SETTLE_STAGGER_MS,
};

type BettingEvent = Extract<
  ClientEvent,
  { type: "betPlaced" | "betWithdrawn" | "satOut" }
>;

function isBettingEvent(event: ClientEvent): event is BettingEvent {
  return (
    event.type === "betPlaced" ||
    event.type === "betWithdrawn" ||
    event.type === "satOut"
  );
}

function withoutLastRound(view: PublicView): PublicView {
  return view.lastRound === null ? view : { ...view, lastRound: null };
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

/** Puts a card where a shuffle has it, or out of sight without a pose. */
function placeCard(card: Instance | undefined, pose: Pose | undefined): void {
  if (card === undefined) {
    return;
  }
  card.pose = pose ?? card.pose;
  card.visibleFrom =
    pose === undefined ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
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

export function createTimeline({
  onWake,
  onError = (error) => reportError(error),
}: {
  onWake: () => void;
  /** Hears an update the timeline couldn't play. It lands the update's view instead. */
  onError?: (error: unknown) => void;
}): Timeline {
  const pools: Readonly<Record<Piece, Pool>> = {
    card: { slots: [], freed: new Set() },
    chip: { slots: [], freed: new Set() },
  };
  const byKey = new Map<PieceKey, Instance>();
  const queue: Array<QueuedEvent> = [];
  const listeners = new Set<DisplayedListener>();
  let changed: Array<InstanceFrame> = [];
  let lastScheduled: Scheduled | null = null;
  let latest: PublicView | null = null;
  let displayedView: PublicView | null = null;
  // Each seat's chips, as of the last event scheduled.
  let purses: ReadonlyMap<SeatNumber, Purse> = new Map();
  const instantReasons = new Set<InstantReason>();
  let finishedRound: FinishedRound | null = null;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;
  /** When the last card cleared is off the table. */
  let clearedBy = Number.NEGATIVE_INFINITY;
  /** The shuffle playing or next to, then any after it. */
  const shuffles: Array<Shuffle> = [];

  function notify(landed: ReadonlyArray<QueuedEvent> = []): void {
    if (displayedView !== null) {
      const events = landed.map(({ event, view }) => ({ event, view }));
      for (const listener of listeners) {
        listener(displayedView, events);
      }
    }
  }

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

  /** The view to show: the table's keeps its last round until the next bets lock, cleared or not. */
  function shown(view: PublicView): PublicView {
    return finishedRound?.clearAt === null ? withoutLastRound(view) : view;
  }

  function stopClearTimer(): void {
    if (clearTimer !== null) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
  }

  function forgetFinishedRound(): void {
    stopClearTimer();
    finishedRound = null;
  }

  /**
   * Counts down to clearing a finished round, from the first frame that shows
   * its results, so a hidden tab doesn't use the time up. A timer wakes the
   * scene then, so nothing renders in between.
   */
  function awaitClearing(now: number): void {
    if (
      displayedView === null ||
      displayedView.round !== null ||
      displayedView.lastRound === null ||
      // The next round takes the cards itself.
      queue.some(({ event }) => event.type === "betsLocked")
    ) {
      return;
    }
    finishedRound ??= {
      summary: displayedView.lastRound,
      clearAt: now + RESULTS_HOLD_MS,
    };
    const { clearAt } = finishedRound;
    if (clearAt === null || clearTimer !== null) {
      return;
    }
    clearTimer = setTimeout(() => {
      clearTimer = null;
      // A hidden tab renders no frames.
      if (instantReasons.size > 0) {
        clearIfDue(clearAt);
      }
      onWake();
    }, clearAt - now);
  }

  /** Takes a finished round off the table: its cards go to the discard, and the view shown has it no more. */
  function clearIfDue(now: number): void {
    if (
      latest === null ||
      displayedView === null ||
      finishedRound === null ||
      finishedRound.clearAt === null ||
      now < finishedRound.clearAt
    ) {
      return;
    }
    stopClearTimer();
    finishedRound = { ...finishedRound, clearAt: null };
    const next = cardLayout(shown(latest));
    for (const move of cardLeaveMoves(restingTargets(), next)) {
      clearedBy = Math.max(clearedBy, play(move, null, now));
    }
    for (const queued of queue) {
      queued.view = shown(queued.view);
    }
    displayedView = shown(displayedView);
    notify();
    if (instantReasons.size > 0) {
      landAll();
    }
  }

  /**
   * Shows the cards of a shuffle from `start`. The table's first shoe goes in
   * before any round, with nothing to show. Returns when what follows can
   * start: at once between rounds, and once the shoe's back mid-round.
   */
  function startShuffle(
    cardCount: number,
    before: PublicView,
    after: PublicView,
    start: number,
  ): number {
    const isMidRound = after.round !== null;
    if (!isMidRound && after.lastRound === null) {
      return start;
    }
    const plan: ShufflePlan = {
      leftInShoe: before.shoe.remaining,
      cardCount,
      inFrontOfCut: shoeCounts(after).inFrontOfCut,
    };
    const end =
      start + (isMidRound ? MID_ROUND_SHUFFLE_MS : shuffleLength(plan));
    const cards = Array.from({ length: SHUFFLE_CARDS }, () => {
      const card = allocate("card", null, SHOE_POSE, BACK_LAYER, NO_JITTER);
      card.visibleFrom = Number.POSITIVE_INFINITY;
      card.freeAt = Number.POSITIVE_INFINITY;
      return card;
    });
    shuffles.push({
      plan,
      front: byKey.get("shoe"),
      cards,
      from: start,
      playedMs: 0,
      end,
      frame: null,
    });
    return isMidRound ? end : start;
  }

  function shufflePlayedMs(
    { plan, from, playedMs, end }: Shuffle,
    now: number,
  ): number {
    const share = end > from ? Math.max(now - from, 0) / (end - from) : 1;
    return playedMs + (shuffleLength(plan) - playedMs) * share;
  }

  /** Plays the rest of the last shuffle faster, so it's over as the shoe's next card leaves. */
  function finishShuffleBy(end: number, now: number): void {
    const shuffle = shuffles.at(-1);
    if (shuffle === undefined || end >= shuffle.end) {
      return;
    }
    shuffle.playedMs = shufflePlayedMs(shuffle, now);
    shuffle.from = Math.max(shuffle.from, now);
    shuffle.end = end;
  }

  function endShuffle({ front, cards }: Shuffle): void {
    cards.forEach(free);
    if (front) {
      front.pose = front.restPose;
      front.visibleFrom = Number.NEGATIVE_INFINITY;
    }
  }

  function endShuffles(): void {
    shuffles.splice(0).forEach(endShuffle);
  }

  function advanceShuffles(now: number): void {
    while (shuffles[0] && now >= shuffles[0].end) {
      endShuffle(shuffles[0]);
      shuffles.shift();
    }
    const shuffle = shuffles[0];
    if (shuffle === undefined || now < shuffle.from) {
      return;
    }
    const { plan, front, cards } = shuffle;
    const frame = shuffleFrame(plan, shufflePlayedMs(shuffle, now));
    shuffle.frame = frame;
    const [shoe, ...others] = frame.blocks.map((block) => block?.front);
    placeCard(front, shoe);
    const poses = [...others, ...frame.loose];
    cards.forEach((card, index) => placeCard(card, poses[index]));
  }

  function resync(view: PublicView): void {
    endShuffles();
    for (const instance of allInstances()) {
      free(instance);
    }
    byKey.clear();
    queue.length = 0;
    lastScheduled = null;
    clearedBy = Number.NEGATIVE_INFINITY;
    if (
      finishedRound !== null &&
      !isSameSummary(finishedRound.summary, view.lastRound)
    ) {
      forgetFinishedRound();
    }
    purses = startingPurses(view);
    for (const [key, { pose, layer }] of tableLayout(shown(view), purses)) {
      allocate(
        pieceOf(key),
        key,
        pose,
        layer,
        key === "shoe" ? NO_JITTER : jitterFrom(hashSeed(key)),
      );
    }
    latest = view;
    displayedView = shown(view);
    notify();
  }

  function restingTargets(): Map<PieceKey, PieceTarget> {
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
    move: Move,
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

  /** `event` is null for a move no event makes. */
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

  /** Every track jumps to its end and the displayed view catches up. */
  function landAll(): void {
    endShuffles();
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
    const landed = queue.splice(0);
    lastScheduled = null;
    clearedBy = Number.NEGATIVE_INFINITY;
    const last = landed.at(-1);
    if (last) {
      displayedView = last.view;
      notify(landed);
    }
  }

  /**
   * When everything a seat's betting event waits for has played: all that's
   * queued but other seats' betting, since seats bet in no order. Its own
   * comes first, so a changed bet's chips don't show in the box too soon.
   */
  function bettingStart(event: BettingEvent, now: number): number {
    const ends = queue.flatMap(({ event: queued, end }) =>
      isBettingEvent(queued) && queued.seat !== event.seat ? [] : [end],
    );
    return Math.max(now, ...ends);
  }

  function startOf(event: ClientEvent, now: number): number {
    if (lastScheduled === null) {
      return now;
    }
    if (isBettingEvent(event)) {
      return bettingStart(event, now);
    }
    const stagger = STAGGERS[event.type];
    const after =
      stagger !== undefined && lastScheduled.type === event.type
        ? lastScheduled.start + stagger
        : lastScheduled.end;
    return Math.max(now, after);
  }

  function schedule(
    event: ClientEvent,
    viewBefore: PublicView,
    viewAfter: PublicView,
    now: number,
  ): void {
    let start = startOf(event, now);
    if (event.type === "betsLocked") {
      // The deal waits for cards still leaving, which it would have cleared
      // itself, so it's no later than without them.
      start = Math.max(start, clearedBy);
      forgetFinishedRound();
    }
    if (event.type === "cardDealt") {
      finishShuffleBy(start, now);
    }
    const view = shown(viewAfter);
    renameKeys(event);
    const current = restingTargets();
    const after = layoutAfter(event, current, view, purses);
    purses = after.purses;
    const { moves } = choreograph(event, current, after.layout);
    let end = start;
    for (const move of moves) {
      end = Math.max(end, play(move, event, start));
    }
    if (event.type === "shoeShuffled") {
      end = Math.max(
        end,
        startShuffle(event.cardCount, viewBefore, viewAfter, start),
      );
    }
    lastScheduled = {
      start,
      end: Math.max(end, lastScheduled?.end ?? end),
      type: event.type,
    };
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
        last.view = shown(view);
      } else {
        displayedView = shown(view);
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
      schedule(event, before, after, now);
      before = after;
    });
    latest = view;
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
    receive(message, now) {
      const view = publicView(message.view);
      if (message.kind === "snapshot") {
        resync(view);
      } else {
        try {
          receiveUpdate(view, message.events, now);
        } catch (error) {
          // Half-played, the update would leave the display behind the
          // table for good, and nothing would be offered to act on.
          resync(view);
          onError(error);
        }
      }
      if (instantReasons.size > 0) {
        landAll();
      }
      onWake();
    },

    advance(now) {
      changed = [];
      clearIfDue(now);
      advanceShuffles(now);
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
      awaitClearing(now);
      return (
        queue.length > 0 ||
        [...allInstances()].some(
          (instance) =>
            instance.tracks.length > 0 ||
            instance.freeAt !== null ||
            instance.jitterIn !== null,
        )
      );
    },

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

    displayed: () => displayedView,

    displayedSeq: () => displayedView?.seq ?? 0,

    shuffle: () => shuffles[0]?.frame ?? null,

    setInstant(reason, on, now) {
      if (on) {
        instantReasons.add(reason);
        landAll();
      } else {
        // A tab the browser froze ran no timers.
        clearIfDue(now);
        instantReasons.delete(reason);
      }
      onWake();
    },

    isInstant: () => instantReasons.size > 0,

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
