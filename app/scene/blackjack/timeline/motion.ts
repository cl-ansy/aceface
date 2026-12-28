import { applyClientEvent, publicView } from "@aceface/engine/blackjack";
import type {
  ClientEvent,
  PublicView,
  RoundSummary,
  SeatNumber,
  TableView,
} from "@aceface/engine/blackjack";

import { cardLayout, tableLayout } from "@/scene/blackjack/pieces/layout";
import { startingPurses } from "@/scene/blackjack/pieces/purse";
import type { Purse } from "@/scene/blackjack/pieces/purse";
import { cardLeaveMoves } from "@/scene/blackjack/timeline/cardMoves";
import {
  choreograph,
  renamedKeys,
} from "@/scene/blackjack/timeline/choreography";
import { layoutAfter } from "@/scene/blackjack/timeline/purseSteps";
import { isSameSummary } from "@/scene/blackjack/timeline/roundSummary";
import type { ShufflePlayer } from "@/scene/blackjack/timeline/shufflePlayer";
import type { TablePool } from "@/scene/blackjack/timeline/tablePool";
import {
  DEAL_STAGGER_MS,
  RESULTS_HOLD_MS,
  SETTLE_STAGGER_MS,
} from "@/scene/blackjack/timeline/timing";
import type {
  GameMotion,
  PlaybackControls,
  QueuedEvent,
} from "@/scene/common/timeline/playback";

/** The round that has ended and lies on the table, or lay there until it was cleared. */
type FinishedRound = {
  readonly summary: RoundSummary;
  /** When its cards leave, null once they have. */
  readonly clearAt: number | null;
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

/**
 * When everything a seat's betting event waits for has played: all that's
 * queued but other seats' betting, since seats bet in no order. Its own
 * comes first, so a changed bet's chips don't show in the box too soon.
 */
function bettingStart(
  event: BettingEvent,
  queued: ReadonlyArray<QueuedEvent<ClientEvent>>,
  now: number,
): number {
  const ends = queued.flatMap(({ event: other, end }) =>
    isBettingEvent(other) && other.seat !== event.seat ? [] : [end],
  );
  return Math.max(now, ...ends);
}

function withoutLastRound(view: PublicView): PublicView {
  return view.lastRound === null ? view : { ...view, lastRound: null };
}

/** Blackjack's part of the timeline: when each event starts, what it moves, and when a finished round is cleared. */
export function createBlackjackMotion(
  pool: TablePool,
  shuffles: ShufflePlayer,
  playback: PlaybackControls<PublicView, ClientEvent>,
): GameMotion<TableView, PublicView, ClientEvent> {
  // Each seat's chips, as of the last event scheduled.
  let purses: ReadonlyMap<SeatNumber, Purse> = new Map();
  let finishedRound: FinishedRound | null = null;
  let clearTimer: ReturnType<typeof setTimeout> | null = null;
  /** When the last card cleared is off the table. */
  let clearedBy = Number.NEGATIVE_INFINITY;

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
    const displayed = playback.displayed();
    if (
      displayed === null ||
      displayed.round !== null ||
      displayed.lastRound === null ||
      // The next round takes the cards itself.
      playback.queued().some(({ event }) => event.type === "betsLocked")
    ) {
      return;
    }
    finishedRound ??= {
      summary: displayed.lastRound,
      clearAt: now + RESULTS_HOLD_MS,
    };
    const { clearAt } = finishedRound;
    if (clearAt === null || clearTimer !== null) {
      return;
    }
    clearTimer = setTimeout(() => {
      clearTimer = null;
      // A hidden tab renders no frames.
      if (playback.isInstant()) {
        clearIfDue(clearAt);
      }
      playback.wake();
    }, clearAt - now);
  }

  /** Takes a finished round off the table: its cards go to the discard, and the view shown has it no more. */
  function clearIfDue(now: number): void {
    const latest = playback.latest();
    if (
      latest === null ||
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
    playback.reshow();
  }

  return {
    publicView,

    applyClientEvent,

    shown,

    rest(view) {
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
    },

    startOf(event, { last, queued }, now) {
      // The deal waits for cards still leaving, which it would have cleared
      // itself, so it's no later than without them.
      const earliest =
        event.type === "betsLocked" ? Math.max(now, clearedBy) : now;
      if (last === null) {
        return earliest;
      }
      if (isBettingEvent(event)) {
        return bettingStart(event, queued, now);
      }
      const stagger = STAGGERS[event.type];
      const after =
        stagger !== undefined && last.event.type === event.type
          ? last.start + stagger
          : last.end;
      return Math.max(earliest, after);
    },

    play(event, before, after, start, now) {
      if (event.type === "betsLocked") {
        forgetFinishedRound();
      }
      if (event.type === "cardDealt") {
        shuffles.finishBy(start, now);
      }
      pool.rename(renamedKeys(event));
      const current = pool.restingTargets();
      const next = layoutAfter(event, current, shown(after), purses);
      purses = next.purses;
      const { moves } = choreograph(event, current, next.layout, next.boxChips);
      let end = start;
      for (const move of moves) {
        end = Math.max(end, pool.play(move, event, start));
      }
      return event.type === "shoeShuffled"
        ? Math.max(end, shuffles.start(event.cardCount, before, after, start))
        : end;
    },

    advance(now) {
      clearIfDue(now);
      shuffles.advance(now);
    },

    stop() {
      shuffles.end();
      clearedBy = Number.NEGATIVE_INFINITY;
    },

    landed: awaitClearing,

    close: stopClearTimer,
  };
}
