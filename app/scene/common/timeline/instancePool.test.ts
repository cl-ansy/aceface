import { describe, expect, it } from "vitest";

import {
  FACE_UP_ROLL,
  LEVEL_PITCH,
  NO_JITTER,
} from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import { createInstancePool } from "@/scene/common/timeline/instancePool";

const POSE: Pose = {
  x: 1,
  y: 2,
  z: 3,
  yaw: 0,
  roll: FACE_UP_ROLL,
  pitch: LEVEL_PITCH,
};
const LAYER = 1;
const TARGET = { pose: POSE, layer: LAYER };
const FRAME_MS = 16;
const CAPACITY = 2;
const DEALT_SEQ = 7;

/** A pool of cards, where one at "square" sits exactly at its pose. */
function cardPool() {
  return createInstancePool({
    capacity: { card: CAPACITY },
    pieceOf: () => "card" as const,
    jitterSeed: (key: string, event: { readonly seq: number } | null) =>
      key === "square" ? null : (event?.seq ?? 0),
  });
}

/** A pool with one card lent and shown, in the first slot. */
function poolWithLentCard() {
  const pool = cardPool();
  const card = pool.lend("card", POSE, LAYER);
  pool.showAt(card, POSE);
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
    const pool = cardPool();
    const card = pool.lend("card", POSE, LAYER);

    const visible = [undefined, POSE].map((pose, frame) => {
      if (pose !== undefined) {
        pool.showAt(card, pose);
      }
      pool.advance(frame * FRAME_MS);
      return pool.changedInstances().map((it) => it.visible);
    });

    expect(visible).toEqual([[false], [true]]);
  });

  it("refuses a piece past its capacity", () => {
    const pool = cardPool();
    pool.rest("dealer:0", TARGET);
    pool.rest("dealer:1", TARGET);

    expect(() => pool.rest("dealer:2", TARGET)).toThrow(
      "All 2 card slots are in use",
    );
  });

  it("leaves a piece with no jitter seed square to its pose", () => {
    const pool = cardPool();

    pool.rest("square", TARGET);

    expect(pool.frameFor("square")?.jitter).toEqual(NO_JITTER);
  });

  it("seeds an entering piece's jitter from the event that brought it", () => {
    const jitters = [DEALT_SEQ, DEALT_SEQ, DEALT_SEQ + 1].map((seq) => {
      const pool = cardPool();
      pool.play(
        {
          kind: "enter",
          piece: "card",
          key: "dealer:0",
          from: POSE,
          path: () => [],
          delayMs: 0,
          layer: LAYER,
          layerChange: null,
          jitterIn: null,
        },
        { seq },
        0,
      );
      return pool.frameFor("dealer:0")?.jitter;
    });

    expect([
      jitters[0]?.x === jitters[1]?.x,
      jitters[0]?.x === jitters[2]?.x,
    ]).toEqual([true, false]);
  });
});
