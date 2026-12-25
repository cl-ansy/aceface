import { describe, expect, it } from "vitest";

import { SHOE_POSE } from "@/scene/blackjack/pieces/layout";
import { createInstancePool } from "@/scene/blackjack/timeline/instancePool";
import { BACK_LAYER } from "@/scene/common/meshes/cards";

const TARGET = { pose: SHOE_POSE, layer: BACK_LAYER };
const FRAME_MS = 16;

/** A pool with one card lent and shown, in the first slot. */
function poolWithLentCard() {
  const pool = createInstancePool();
  const card = pool.lendCard();
  pool.showAt(card, SHOE_POSE);
  pool.advance(0);
  return { pool, card };
}

describe("the instance pool", () => {
  it("reports a freed slot hidden once", () => {
    const { pool, card } = poolWithLentCard();
    pool.free(card);

    const reports = [FRAME_MS, 2 * FRAME_MS].map((now) => {
      pool.advance(now);
      return pool
        .changedInstances()
        .map(({ slot, visible }) => ({ slot, visible }));
    });

    expect(reports).toEqual([[{ slot: card.slot, visible: false }], []]);
  });

  it("uses a freed slot again", () => {
    const { pool, card } = poolWithLentCard();
    pool.rest("dealer:0", TARGET);
    pool.free(card);

    pool.rest("dealer:1", TARGET);

    expect(pool.frameFor("dealer:1")?.slot).toBe(card.slot);
  });

  it("shows nothing of a lent card until it's placed", () => {
    const pool = createInstancePool();
    const card = pool.lendCard();

    const visible = [undefined, SHOE_POSE].map((pose, frame) => {
      if (pose !== undefined) {
        pool.showAt(card, pose);
      }
      pool.advance(frame * FRAME_MS);
      return pool.changedInstances().map((it) => it.visible);
    });

    expect(visible).toEqual([[false], [true]]);
  });
});
