import { SHOE_POSE } from "@/scene/blackjack/pieces/layout";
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
  /** The seq of its shoeShuffled. */
  readonly seq: number;
  /** The shoe's front card, once it plays, and the others it draws. */
  front: TableInstance | undefined;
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
  /** The seq of the last shuffle to start playing. */
  let startedSeq = 0;

  /** Shows the cards of a shuffle from `start`, at its own pace. */
  function startShuffle(plan: ShufflePlan, seq: number, start: number): void {
    const cards = Array.from({ length: SHUFFLE_CARDS }, () =>
      pool.lend("card", SHOE_POSE, BACK_LAYER),
    );
    shuffles.push({
      plan,
      seq,
      front: undefined,
      cards,
      from: start,
      playedMs: 0,
      end: start + shuffleLength(plan),
      frame: null,
    });
  }

  function shufflePlayedMs(
    { plan, from, playedMs, end }: Shuffle,
    now: number,
  ): number {
    const share = end > from ? Math.max(now - from, 0) / (end - from) : 1;
    return playedMs + (shuffleLength(plan) - playedMs) * share;
  }

  /**
   * Plays what's left of the last shuffle at the pace of one that takes
   * MID_ROUND_SHUFFLE_MS, for a round that waits for it. Returns when it's
   * over, or `now` with none to wait for.
   */
  function hurryShuffle(now: number): number {
    const shuffle = shuffles.at(-1);
    if (shuffle === undefined) {
      return now;
    }
    const length = shuffleLength(shuffle.plan);
    shuffle.playedMs = shufflePlayedMs(shuffle, now);
    shuffle.from = Math.max(shuffle.from, now);
    const leftMs = (1 - shuffle.playedMs / length) * MID_ROUND_SHUFFLE_MS;
    shuffle.end = Math.min(shuffle.end, shuffle.from + leftMs);
    return shuffle.end;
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
    startedSeq = 0;
  }

  /** The shoe's front card. A shoe that was empty until this shuffle has none yet. */
  function shoeFront(): TableInstance | undefined {
    if (pool.at("shoe") === undefined) {
      pool.rest("shoe", { pose: SHOE_POSE, layer: BACK_LAYER });
    }
    return pool.at("shoe");
  }

  function advanceShuffles(now: number): void {
    while (shuffles[0] && now >= shuffles[0].end) {
      startedSeq = shuffles[0].seq;
      endShuffle(shuffles[0]);
      shuffles.shift();
    }
    const shuffle = shuffles[0];
    if (shuffle === undefined || now < shuffle.from) {
      return;
    }
    startedSeq = shuffle.seq;
    shuffle.front ??= shoeFront();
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
    hurry: hurryShuffle,
    advance: advanceShuffles,
    end: endShuffles,
    /** The shoe's cards as a shuffle has them now, or null while they stand in the shoe. */
    frame: () => shuffles[0]?.frame ?? null,
    startedSeq: () => startedSeq,
  };
}

export type ShufflePlayer = ReturnType<typeof createShufflePlayer>;
