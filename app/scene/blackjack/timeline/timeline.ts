import { applyClientEvent, publicView } from "@aceface/engine/blackjack";
import type {
  PublicView,
  RoundSummary,
  SeatNumber,
  ClientEvent,
} from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { cardLayout, tableLayout } from "@/scene/blackjack/layout";
import type { Piece, PieceKey } from "@/scene/blackjack/layout";
import { startingPurses } from "@/scene/blackjack/purse";
import type { Purse } from "@/scene/blackjack/purse";
import { shoeCounts } from "@/scene/blackjack/shoeStackBody";
import { isSameSummary } from "@/scene/blackjack/roundSummary";
import { cardLeaveMoves } from "@/scene/blackjack/timeline/cardMoves";
import {
  choreograph,
  renamedKeys,
} from "@/scene/blackjack/timeline/choreography";
import { createInstancePool } from "@/scene/blackjack/timeline/instancePool";
import type {
  Instance,
  InstanceFrame,
} from "@/scene/blackjack/timeline/instancePool";
import { layoutAfter } from "@/scene/blackjack/timeline/purseSteps";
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

export function createTimeline({
  onWake,
  onError = (error) => reportError(error),
}: {
  onWake: () => void;
  /** Hears an update the timeline couldn't play. It lands the update's view instead. */
  onError?: (error: unknown) => void;
}): Timeline {
  const pool = createInstancePool();
  const queue: Array<QueuedEvent> = [];
  const listeners = new Set<DisplayedListener>();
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
    for (const move of cardLeaveMoves(pool.restingTargets(), next)) {
      clearedBy = Math.max(clearedBy, pool.play(move, null, now));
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
    const cards = Array.from({ length: SHUFFLE_CARDS }, () => pool.lendCard());
    shuffles.push({
      plan,
      front: pool.at("shoe"),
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
    for (const card of cards) {
      pool.free(card);
    }
    if (front) {
      pool.putBack(front);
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
    if (front) {
      pool.showAt(front, shoe);
    }
    const poses = [...others, ...frame.loose];
    cards.forEach((card, index) => pool.showAt(card, poses[index]));
  }

  function resync(view: PublicView): void {
    endShuffles();
    pool.clear();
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
    for (const [key, target] of tableLayout(shown(view), purses)) {
      pool.rest(key, target);
    }
    latest = view;
    displayedView = shown(view);
    notify();
  }

  /** Every track jumps to its end and the displayed view catches up. */
  function landAll(): void {
    endShuffles();
    pool.landAll();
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
    pool.rename(renamedKeys(event));
    const current = pool.restingTargets();
    const after = layoutAfter(event, current, view, purses);
    purses = after.purses;
    const { moves } = choreograph(event, current, after.layout);
    let end = start;
    for (const move of moves) {
      end = Math.max(end, pool.play(move, event, start));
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
      clearIfDue(now);
      advanceShuffles(now);
      pool.advance(now);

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
      return queue.length > 0 || pool.isMoving();
    },

    changedInstances: () => pool.changedInstances(),

    slotCount: (piece) => pool.slotCount(piece),

    frameFor: (key) => pool.frameFor(key),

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
      pool.redrawAll();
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
