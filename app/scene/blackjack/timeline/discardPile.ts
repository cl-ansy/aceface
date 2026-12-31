import type { PublicView } from "@aceface/engine/blackjack";

import { discardPose } from "@/scene/blackjack/pieces/layout";
import {
  discardBlock,
  discardCount,
} from "@/scene/blackjack/pieces/shoeStackBody";
import type { TablePool } from "@/scene/blackjack/timeline/tablePool";
import { BACK_LAYER } from "@/scene/common/meshes/cards";

/** The discards as they'll be once `view`'s last round is in the holder. */
export function discardsAfterRound(view: PublicView): number {
  return discardCount({ ...view, lastRound: null });
}

/** The cards in the discard holder, which pile up as each one lands. Its top card is the pool's. */
export function createDiscardPile(pool: TablePool) {
  /** When each card on its way lands, until they all have. */
  let landings: ReadonlyArray<number> = [];
  let shown = 0;

  function countAt(view: PublicView, now: number): number {
    // A round on the table when the next bets lock has its cards' landings
    // here before it ends.
    if (landings.length === 0 || view.round !== null) {
      return discardCount(view);
    }
    // The cards are out of the view at once when the hold clears them, and
    // only once they've all landed when the next round does.
    const onTheirWay = landings.filter((end) => end > now).length;
    return Math.max(discardsAfterRound(view) - onTheirWay, 0);
  }

  return {
    /** Takes a round's cards, each as it lands. */
    collect(ends: ReadonlyArray<number>): void {
      landings = ends;
    },

    /** Shows what lies there by `now`, or nothing while a shuffle has it. */
    show(view: PublicView | null, now: number): void {
      const count = view === null ? 0 : countAt(view, now);
      const top = pool.at("discard");
      if (count === shown && (top !== undefined || count === 0)) {
        return;
      }
      shown = count;
      if (top) {
        pool.free(top);
      }
      if (count > 0) {
        pool.rest("discard", { pose: discardPose(count), layer: BACK_LAYER });
      }
    },

    /** Forgets the last cards' landings once the view shown is past them. */
    landed(now: number): void {
      if (landings.every((end) => end <= now)) {
        landings = [];
      }
    },

    stop(): void {
      landings = [];
    },

    block: () => discardBlock(shown),
  };
}
