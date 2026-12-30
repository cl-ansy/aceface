import { applyClientEvent, publicView } from "@aceface/engine/blackjack";
import type {
  ClientEvent,
  PublicView,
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
import type { ShufflePlayer } from "@/scene/blackjack/timeline/shufflePlayer";
import type { TablePool } from "@/scene/blackjack/timeline/tablePool";
import {
  DEAL_STAGGER_MS,
  SETTLE_STAGGER_MS,
} from "@/scene/blackjack/timeline/timing";
import type {
  GameMotion,
  PlaybackControls,
  QueuedEvent,
} from "@/scene/common/timeline/playback";
import { createResultsHold } from "@/scene/common/timeline/resultsHold";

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

/** Blackjack's part of the timeline: when each event starts, what it moves, and when a finished round is cleared. */
export function createBlackjackMotion(
  pool: TablePool,
  shuffles: ShufflePlayer,
  playback: PlaybackControls<PublicView, ClientEvent>,
): GameMotion<TableView, PublicView, ClientEvent> {
  // Each seat's chips, as of the last event scheduled.
  let purses: ReadonlyMap<SeatNumber, Purse> = new Map();
  /** When the last card cleared is off the table. */
  let clearedBy = Number.NEGATIVE_INFINITY;

  const hold = createResultsHold(playback, {
    endedAt: ({ lastRoundEndedAt }) => lastRoundEndedAt,
    holdsFrom: (now) => now,
    clear(view, now) {
      const next = cardLayout(view);
      for (const move of cardLeaveMoves(pool.restingTargets(), next)) {
        clearedBy = Math.max(clearedBy, pool.play(move, null, now));
      }
    },
  });

  return {
    publicView,

    applyClientEvent,

    shown: hold.shown,

    rest(view, now) {
      hold.rest(view, now);
      purses = startingPurses(view);
      for (const [key, target] of tableLayout(hold.shown(view), purses)) {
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
      hold.follow(after);
      if (event.type === "cardDealt") {
        shuffles.finishBy(start, now);
      }
      pool.rename(renamedKeys(event));
      const current = pool.restingTargets();
      const next = layoutAfter(event, current, hold.shown(after), purses);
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
      hold.clearIfDue(now);
      shuffles.advance(now);
    },

    stop() {
      shuffles.end();
      clearedBy = Number.NEGATIVE_INFINITY;
    },

    landed: (now) => hold.landed(now),

    close: hold.close,
  };
}
