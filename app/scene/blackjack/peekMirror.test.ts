import { describe, expect, it } from "vitest";

import { publicView, SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { Hand, PublicView } from "@aceface/engine/blackjack";

import { TABLE } from "@/lib/table";
import { cardLayout } from "@/scene/blackjack/layout";
import type { PieceKey, PieceTarget } from "@/scene/blackjack/layout";
import type { Pose } from "@/scene/blackjack/pose";
import { cardLeaveMoves } from "@/scene/blackjack/timeline/choreography";
import {
  clearanceOverFelt,
  clearanceOverPeekMirror,
  EXTREME_JITTERS,
  messageTable,
} from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { samplePose, trackDuration } from "@/scene/blackjack/timeline/tracks";
import { CARD_LENGTH, CARD_WIDTH } from "@/scene/common/meshes/cards";
import {
  PEEK_MIRROR_DEPTH,
  PEEK_MIRROR_WIDTH,
} from "@/scene/common/meshes/peekMirror";

// Seven first cards, then the dealer's 7 up, so the deal needs no peek.
const SEVEN_SEAT_SHOE: Hand = ["H2", "H3", "H4", "H5", "H6", "S2", "S3", "D7"];
// The most cards a dealer can take, when they hit soft 17.
const LONGEST_DEALER_HAND: Hand = [
  ...Array.from({ length: 7 }, () => "HA" as const),
  "H5",
  ...Array.from({ length: 5 }, () => "HA" as const),
];
const STEP_MS = 5;
const DEAL_OVER_MS = 15_000;
/** The rack's flat rim, which runs toward the players from its troughs' end. */
const RACK_RIM_Z = -1.788;
/** Past this far from the block's middle, no card reaches it. */
const REACH =
  Math.hypot(CARD_WIDTH, CARD_LENGTH) / 2 +
  Math.hypot(PEEK_MIRROR_WIDTH, PEEK_MIRROR_DEPTH) / 2 +
  0.1;

function isNear({ x, z }: Pose): boolean {
  return Math.hypot(x - TABLE.peekMirror.x, z - TABLE.peekMirror.z) < REACH;
}

/** The lowest any of these poses passes over the block, at any jitter. */
function lowestOverMirror(poses: ReadonlyArray<Pose>): number {
  return poses
    .filter(isNear)
    .flatMap((pose) =>
      EXTREME_JITTERS.map((jitter) =>
        clearanceOverPeekMirror({ pose, jitter }),
      ),
    )
    .reduce((low, clearance) => Math.min(low, clearance), Infinity);
}

/** A seven-seat round as it's dealt, and every pose its cards take on the way. */
function sevenSeatDeal(): {
  readonly view: PublicView;
  readonly poses: ReadonlyArray<Pose>;
} {
  const table = messageTable(SEAT_NUMBERS, SEVEN_SEAT_SHOE);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  for (const seat of SEAT_NUMBERS) {
    timeline.receive(table.bet(seat), 0);
  }
  const view = publicView(table.snapshot().view);
  const poses: Array<Pose> = [];
  for (let now = 0; now < DEAL_OVER_MS; now += STEP_MS) {
    timeline.advance(now);
    for (const frame of timeline.changedInstances()) {
      if (frame.piece === "card" && frame.visible) {
        poses.push(frame.pose);
      }
    }
  }
  return { view, poses };
}

/** Every pose the view's cards take on their way to the discard. */
function collectedPoses(view: PublicView): ReadonlyArray<Pose> {
  const resting: ReadonlyMap<PieceKey, PieceTarget> = cardLayout(view);
  return cardLeaveMoves(resting, new Map()).flatMap((move) => {
    const from = "key" in move ? resting.get(move.key)?.pose : undefined;
    if (from === undefined || ("key" in move && move.key === "shoe")) {
      return [];
    }
    const segments = move.path(from);
    const track = { start: 0, from, segments, layerChange: null };
    return Array.from(
      { length: trackDuration(track) / STEP_MS + 1 },
      (_, step) => samplePose(track, step * STEP_MS),
    );
  });
}

function withDealerHand(view: PublicView, dealer: Hand): PublicView {
  if (view.round === null) {
    throw new Error("No round is being played");
  }
  return { ...view, round: { ...view.round, dealer } };
}

describe("the peek mirror", () => {
  const deal = sevenSeatDeal();
  const lowestDealt = lowestOverMirror(deal.poses);
  const longestHand = withDealerHand(deal.view, LONGEST_DEALER_HAND);

  it("stands clear of the chip rack's rim", () => {
    expect(TABLE.peekMirror.z - PEEK_MIRROR_DEPTH / 2).toBeGreaterThan(
      RACK_RIM_Z,
    );
  });

  it("stands clear of the longest dealer hand", () => {
    const resting = [...cardLayout(longestHand).values()].map(
      ({ pose }) => pose,
    );

    expect(lowestOverMirror(resting)).toBe(Infinity);
  });

  it("is passed over by dealt cards, so the check below holds them", () => {
    expect(lowestDealt).toBeLessThan(Infinity);
  });

  it("is never touched by a card of a seven-seat deal", () => {
    expect(lowestDealt).toBeGreaterThan(0);
  });

  it("is never touched by a card on its way to the discard", () => {
    expect(lowestOverMirror(collectedPoses(longestHand))).toBeGreaterThan(0);
  });
});

describe("a card on its way to the discard", () => {
  it("never passes through the felt as it turns over", () => {
    const lowest = Math.min(
      ...collectedPoses(sevenSeatDeal().view).map(clearanceOverFelt),
    );

    expect(lowest).toBeGreaterThanOrEqual(0);
  });

  it("leaves before the cards it lies on", () => {
    const hand = cardLeaveMoves(cardLayout(sevenSeatDeal().view), new Map())
      .flatMap((move) => ("key" in move ? [move] : []))
      .filter(({ key }) => key.startsWith("hand:0:"))
      .toSorted((a, b) => a.delayMs - b.delayMs)
      .map(({ key }) => key);

    expect(hand).toEqual(["hand:0:1", "hand:0:0"]);
  });
});
