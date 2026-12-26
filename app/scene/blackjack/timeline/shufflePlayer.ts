import type { PublicView } from "@aceface/engine/blackjack";

import { SHOE_POSE } from "@/scene/blackjack/pieces/layout";
import { shoeCounts } from "@/scene/blackjack/pieces/shoeStackBody";
import type {
  TableInstance,
  TablePool,
} from "@/scene/blackjack/timeline/tablePool";
import {
  SHUFFLE_CARDS,
  shuffleFrame,
  shuffleLength,
} from "@/scene/blackjack/timeline/shuffle";
import type {
  ShuffleFrame,
  ShufflePlan,
} from "@/scene/blackjack/timeline/shuffle";
import { MID_ROUND_SHUFFLE_MS } from "@/scene/blackjack/timeline/timing";
import { BACK_LAYER } from "@/scene/common/meshes/cards";

/** A shuffle playing or about to. */
type Shuffle = {
  readonly plan: ShufflePlan;
  /** The shoe's front card, and the others the shuffle draws. */
  readonly front: TableInstance | undefined;
  readonly cards: ReadonlyArray<TableInstance>;
  /** It has played `playedMs` of its own time at `from`, and plays the rest by `end`. */
  from: number;
  playedMs: number;
  end: number;
  frame: ShuffleFrame | null;
};

/** Plays shuffles one after another, with cards lent by the pool. */
export function createShufflePlayer(pool: TablePool) {
  /** The shuffle playing or next to, then any after it. */
  const shuffles: Array<Shuffle> = [];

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
    const cards = Array.from({ length: SHUFFLE_CARDS }, () =>
      pool.lend("card", SHOE_POSE, BACK_LAYER),
    );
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

  return {
    start: startShuffle,
    finishBy: finishShuffleBy,
    advance: advanceShuffles,
    end: endShuffles,
    /** The shoe's cards as a shuffle has them now, or null while they stand in the shoe. */
    frame: () => shuffles[0]?.frame ?? null,
  };
}

export type ShufflePlayer = ReturnType<typeof createShufflePlayer>;
