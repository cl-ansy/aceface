import { applyClientEvent, publicView } from "@aceface/engine/blackjack";
import type {
  ClientEvent,
  PublicView,
  SeatNumber,
  TableView,
} from "@aceface/engine/blackjack";

import {
  cardLayout,
  pieceOf,
  tableLayout,
} from "@/scene/blackjack/pieces/layout";
import type { PieceKey } from "@/scene/blackjack/pieces/layout";
import { startingPurses } from "@/scene/blackjack/pieces/purse";
import type { Purse } from "@/scene/blackjack/pieces/purse";
import {
  shoeCounts,
  standingShoe,
} from "@/scene/blackjack/pieces/shoeStackBody";
import type { ShoeBody } from "@/scene/blackjack/pieces/shoeStackBody";
import {
  cardLeaveMoves,
  withoutTurnSound,
} from "@/scene/blackjack/timeline/cardMoves";
import {
  choreograph,
  renamedKeys,
} from "@/scene/blackjack/timeline/choreography";
import {
  createDiscardPile,
  discardsAfterRound,
} from "@/scene/blackjack/timeline/discardPile";
import { layoutAfter } from "@/scene/blackjack/timeline/purseSteps";
import type { ShufflePlan } from "@/scene/blackjack/timeline/shuffle";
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
import type { PieceTarget } from "@/scene/common/timeline/moves";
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

type ShoeShuffled = Extract<ClientEvent, { type: "shoeShuffled" }>;

/** A shuffle between rounds. It waits for the last round's cards to be in the discard holder, since it takes them too. */
type NextShuffle = {
  readonly plan: ShufflePlan;
  /** The seq of its shoeShuffled. */
  readonly seq: number;
  /** The shoe as it stands until the shuffle starts. */
  readonly shoe: PublicView["shoe"];
  /** Null until the cards set off. */
  startsAt: number | null;
};

function planOf(
  { cardCount }: ShoeShuffled,
  before: PublicView,
  after: PublicView,
): ShufflePlan {
  const leftInShoe = before.shoe.remaining;
  return {
    leftInShoe,
    cardCount,
    inFrontOfCut: shoeCounts(after).inFrontOfCut,
    isFreshDeck: discardsAfterRound(before) === 0,
  };
}

/** The shuffle an ended round brings, or null for the table's first shoe, which goes in before any round with nothing to show. */
function shuffleAfterRound(
  event: ShoeShuffled,
  before: PublicView,
  after: PublicView,
): NextShuffle | null {
  return after.lastRound === null
    ? null
    : {
        plan: planOf(event, before, after),
        seq: event.seq,
        shoe: before.shoe,
        startsAt: null,
      };
}

/** How many cards `next` no longer has. */
function cardsLeaving(
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): number {
  return [...current.keys()].filter(
    (key) => key !== "shoe" && pieceOf(key) === "card" && !next.has(key),
  ).length;
}

export type BlackjackMotion = GameMotion<TableView, PublicView, ClientEvent> & {
  /** Every block of cards on the table: the shoe or a shuffle's piles, then the discards. */
  readonly blocks: () => ShoeBody;
};

/** Blackjack's part of the timeline: when each event starts, what it moves, and when a finished round is cleared. */
export function createBlackjackMotion(
  pool: TablePool,
  shuffles: ShufflePlayer,
  playback: PlaybackControls<PublicView, ClientEvent>,
): BlackjackMotion {
  // Each seat's chips, as of the last event scheduled.
  let purses: ReadonlyMap<SeatNumber, Purse> = new Map();
  /** When the last card cleared is off the table. */
  let clearedBy = Number.NEGATIVE_INFINITY;
  let nextShuffle: NextShuffle | null = null;
  const discards = createDiscardPile(pool);

  /** The view with the shoe as the table shows it: the old one, until a shuffle that's waiting starts. */
  function withShownShoe(view: PublicView): PublicView {
    return nextShuffle !== null && view.seq >= nextShuffle.seq
      ? { ...view, shoe: nextShuffle.shoe }
      : view;
  }

  /** Where the round's pieces and the shoe's front card rest. The discards' top card is no layout's. */
  function restingPieces(): ReadonlyMap<PieceKey, PieceTarget> {
    const targets = pool.restingTargets();
    targets.delete("discard");
    return targets;
  }

  /** The discards under a round's cards about to join them. */
  function discardsUnder(view: PublicView, joining: number): number {
    return discardsAfterRound(withShownShoe(view)) - joining;
  }

  function startNextShuffle(start: number): void {
    if (nextShuffle !== null && nextShuffle.startsAt === null) {
      nextShuffle.startsAt = start;
      shuffles.start(nextShuffle.plan, nextShuffle.seq, start);
    }
  }

  /** Takes a round's cards on their way to the discard holder, and starts any shuffle waiting for them once they're in. */
  function collect(ends: ReadonlyArray<number>, now: number): void {
    discards.collect(ends);
    clearedBy = Math.max(now, ...ends);
    startNextShuffle(clearedBy);
  }

  /** The view the discards are counted from, or null while a shuffle has them. */
  function discardsView(): PublicView | null {
    const displayed = playback.displayed();
    return displayed === null ||
      shuffles.frame() !== null ||
      shuffles.startedSeq() > displayed.seq
      ? null
      : withShownShoe(displayed);
  }

  const hold = createResultsHold(playback, {
    endedAt: ({ lastRoundEndedAt }) => lastRoundEndedAt,
    holdsFrom: (now) => now,
    clear(view, now) {
      const current = restingPieces();
      const next = cardLayout(withShownShoe(view));
      const leaving = cardsLeaving(current, next);
      const moves = cardLeaveMoves(current, next, discardsUnder(view, leaving));
      collect(
        moves.map((move) => pool.play(move, null, now)),
        now,
      );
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

    play(event, before, after, start, now, following) {
      hold.follow(after);
      if (event.type === "shoeShuffled" && after.round === null) {
        nextShuffle = shuffleAfterRound(event, before, after);
      }
      pool.rename(renamedKeys(event));
      const current = restingPieces();
      // The shoe's next card is dealt from the new shoe.
      const shown = hold.shown(
        event.type === "cardDealt" ? after : withShownShoe(after),
      );
      const next = layoutAfter(event, current, shown, purses);
      purses = next.purses;
      const leaving = cardsLeaving(current, next.layout);
      const { moves } = choreograph(
        event,
        current,
        next.layout,
        next.boxChips,
        discardsUnder(after, leaving),
      );
      const isFaceDownNext =
        following?.type === "cardDealt" && following.faceDown;
      let end = start;
      const ends: Array<number> = [];
      for (const move of moves) {
        const moveEnd = pool.play(
          isFaceDownNext ? withoutTurnSound(move) : move,
          event,
          start,
        );
        end = Math.max(end, moveEnd);
        if (move.kind === "leave" && move.piece === "card") {
          ends.push(moveEnd);
        }
      }
      if (event.type === "betsLocked") {
        if (ends.length > 0) {
          collect(ends, start);
        }
        return Math.max(end, shuffles.hurry(now));
      }
      if (event.type === "shoeShuffled") {
        if (after.round !== null) {
          shuffles.start(planOf(event, before, after), event.seq, start);
          return Math.max(end, shuffles.hurry(now));
        }
        if (shown.lastRound === null) {
          startNextShuffle(Math.max(start, clearedBy));
        }
      }
      return end;
    },

    advance(now) {
      hold.clearIfDue(now);
      shuffles.advance(now);
      if (
        nextShuffle !== null &&
        nextShuffle.startsAt !== null &&
        now >= nextShuffle.startsAt
      ) {
        nextShuffle = null;
      }
      discards.show(discardsView(), now);
    },

    stop() {
      shuffles.end();
      nextShuffle = null;
      discards.stop();
      clearedBy = Number.NEGATIVE_INFINITY;
    },

    landed(now) {
      discards.landed(now);
      hold.landed(now);
    },

    blocks() {
      const displayed = playback.displayed();
      const { blocks, cutCard } =
        shuffles.frame() ?? standingShoe(displayed && withShownShoe(displayed));
      const [shoe = null, second = null, third = null] = blocks;
      return { blocks: [shoe, second, third, discards.block()], cutCard };
    },

    close: hold.close,
  };
}
