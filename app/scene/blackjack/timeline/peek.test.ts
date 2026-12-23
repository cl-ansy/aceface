import { describe, expect, it } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import { TABLE } from "@/lib/table";
import {
  clearanceOver,
  clearanceOverFelt,
  clearanceOverPeekMirror,
  EXTREME_JITTERS,
  messageTable,
} from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { InstanceFrame } from "@/scene/blackjack/timeline/timeline";
import {
  BACK_LAYER,
  CARD_LENGTH,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

const SEAT = 3;
// Seat 3 is dealt 10-9 against a king up, with a 7 or an ace in the hole.
const NO_BLACKJACK_SHOE: Hand = ["ST", "HK", "D9", "C7"];
const BLACKJACK_SHOE: Hand = ["ST", "HK", "D9", "SA"];
const STEP_MS = 10;

type PeekFrame = {
  readonly hole: InstanceFrame;
  readonly upcard: InstanceFrame;
};

/** The dealer's cards from the deal's landing until the peek's, STEP_MS apart. */
function peekFrames(shoe: Hand): ReadonlyArray<PeekFrame> {
  const table = messageTable([SEAT], shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  const deal = table.bet();
  const peeked =
    deal.kind === "update"
      ? deal.events.find(({ type }) => type === "dealerPeeked")
      : undefined;
  if (peeked === undefined) {
    throw new Error("The dealer didn't peek");
  }
  timeline.receive(deal, 0);
  const frames: Array<PeekFrame> = [];
  for (let now = 0; timeline.displayedSeq() < peeked.seq; now += STEP_MS) {
    timeline.advance(now);
    const hole = timeline.frameFor("dealer:1");
    const upcard = timeline.frameFor("dealer:0");
    if (timeline.displayedSeq() >= peeked.seq - 1 && hole && upcard) {
      frames.push({ hole, upcard });
    }
  }
  return frames;
}

describe("the dealer's peek", () => {
  const frames = peekFrames(NO_BLACKJACK_SHOE);
  const poses = frames.map(({ hole }) => hole.pose);
  const resting = poses[0];
  if (resting === undefined) {
    throw new Error("The peek showed no frames");
  }

  it("slides the hole card over the middle of the mirror", () => {
    const over = poses.filter(
      ({ x, z }) =>
        Math.abs(TABLE.peekMirror.x - x) <= CARD_WIDTH / 2 + 1e-9 &&
        Math.abs(TABLE.peekMirror.z - z) <= CARD_LENGTH / 2,
    );

    expect(over).not.toEqual([]);
  });

  it("looks the same with a blackjack as without", () => {
    expect(peekFrames(BLACKJACK_SHOE)).toEqual(frames);
  });

  it("shows the back on both sides of the hole card", () => {
    expect(new Set(frames.map(({ hole }) => hole.layer))).toEqual(
      new Set([BACK_LAYER]),
    );
  });

  it("puts the hole card back exactly where it was", () => {
    expect(poses.at(-1)).toEqual(resting);
  });

  it("keeps the hole card out of the felt", () => {
    expect(Math.min(...poses.map(clearanceOverFelt))).toBeGreaterThan(0);
  });

  it("keeps the hole card out of the mirror's block", () => {
    const clearances = poses.flatMap((pose) =>
      EXTREME_JITTERS.map((jitter) =>
        clearanceOverPeekMirror({ pose, jitter }),
      ),
    );

    expect(Math.min(...clearances)).toBeGreaterThan(0);
  });

  it("keeps the hole card out of the upcard", () => {
    const clearances = frames.flatMap(({ hole, upcard }) =>
      EXTREME_JITTERS.flatMap((above) =>
        EXTREME_JITTERS.map((below) =>
          clearanceOver(
            { pose: upcard.pose, jitter: below },
            { pose: hole.pose, jitter: above },
          ),
        ),
      ),
    );

    expect(Math.min(...clearances)).toBeGreaterThan(0);
  });

  it("moves nothing in instant mode", () => {
    const table = messageTable([SEAT], NO_BLACKJACK_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive(table.snapshot(), 0);
    timeline.setInstant("reducedMotion", true, 0);

    timeline.receive(table.bet(), 0);

    expect([timeline.advance(0), timeline.frameFor("dealer:1")?.pose]).toEqual([
      false,
      resting,
    ]);
  });
});
