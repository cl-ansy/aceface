import { describe, expect, it } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import type { Jitter } from "@/scene/blackjack/pose";
import {
  clearanceBetween,
  clearanceOverFelt,
  EXTREME_JITTERS,
  messageTable,
} from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { InstanceFrame } from "@/scene/blackjack/timeline/timeline";
import { BACK_LAYER } from "@/scene/common/meshes/cards";

const SEAT = 3;
// Seat 3 is dealt 10-9 against a king up, with a 7 or an ace in the hole.
const NO_BLACKJACK_SHOE: Hand = ["ST", "HK", "D9", "C7"];
const BLACKJACK_SHOE: Hand = ["ST", "HK", "D9", "SA"];
const STEP_MS = 10;
/** Less than this between two frames, a card has all but stopped. */
const STOPPED = 1e-3;

type DealerFrame = {
  readonly hole: InstanceFrame;
  readonly upcard: InstanceFrame;
};
type DealerEvent = "dealerPeeked" | "holeCardRevealed";

function seqOf(message: TableMessage, type: DealerEvent): number {
  const event =
    message.kind === "update"
      ? message.events.find((candidate) => candidate.type === type)
      : undefined;
  if (event === undefined) {
    throw new Error(`The deal had no ${type}`);
  }
  return event.seq;
}

/** The dealer's cards through one event of a deal, from the event before's landing to its own. */
function dealerFrames(
  shoe: Hand,
  type: DealerEvent,
): ReadonlyArray<DealerFrame> {
  const table = messageTable([SEAT], shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  const deal = table.bet();
  const seq = seqOf(deal, type);
  timeline.receive(deal, 0);
  const frames: Array<DealerFrame> = [];
  for (let now = 0; timeline.displayedSeq() < seq; now += STEP_MS) {
    timeline.advance(now);
    const hole = timeline.frameFor("dealer:1");
    const upcard = timeline.frameFor("dealer:0");
    if (timeline.displayedSeq() >= seq - 1 && hole && upcard) {
      frames.push({ hole, upcard });
    }
  }
  return frames;
}

function scaled({ x, z, yaw }: Jitter, share: number): Jitter {
  return { x: x * share, z: z * share, yaw: yaw * share };
}

/** The closest the two cards come, each jittered as far as any card can be. */
function closest(frames: ReadonlyArray<DealerFrame>): number {
  const resting = frames[0]?.hole.jitter.yaw ?? 0;
  return Math.min(
    ...frames.flatMap(({ hole, upcard }) => {
      const share = hole.jitter.yaw / resting;
      return EXTREME_JITTERS.flatMap((holeJitter) =>
        EXTREME_JITTERS.map((upcardJitter) =>
          clearanceBetween(
            { pose: hole.pose, jitter: scaled(holeJitter, share) },
            { pose: upcard.pose, jitter: scaled(upcardJitter, share) },
          ),
        ),
      );
    }),
  );
}

function lowestOverFelt(frames: ReadonlyArray<DealerFrame>): number {
  return Math.min(
    ...frames.flatMap(({ hole, upcard }) => [
      clearanceOverFelt(hole.pose),
      clearanceOverFelt(upcard.pose),
    ]),
  );
}

describe("the dealer's peek", () => {
  const frames = dealerFrames(NO_BLACKJACK_SHOE, "dealerPeeked");
  const middle = frames[Math.floor(frames.length / 2)];
  const [resting] = frames;
  if (middle === undefined || resting === undefined) {
    throw new Error("The peek showed no frames");
  }

  it("squares the upcard on the hole card at the hood", () => {
    const [hole, upcard] = [middle.hole, middle.upcard].map(
      ({ pose, jitter }) => [
        pose.x + jitter.x,
        pose.z + jitter.z,
        pose.yaw + jitter.yaw,
      ],
    );

    expect(upcard).toEqual(hole);
  });

  it("turns the cards sideways at the hood", () => {
    expect(middle.hole.pose.yaw).toBeCloseTo(Math.PI / 2);
  });

  it("never stops on the way to the hood", () => {
    const way = frames.map(({ hole }) => hole.pose);
    const arrival = way.findIndex(({ x }) => x === middle.hole.pose.x);
    const steps = way.slice(2, arrival - 1).map((pose, index) => {
      const before = way[index + 1] ?? pose;
      return Math.hypot(
        pose.x - before.x,
        pose.z - before.z,
        pose.yaw - before.yaw,
      );
    });

    expect(Math.min(...steps)).toBeGreaterThan(STOPPED);
  });

  it("looks the same with a blackjack as without", () => {
    expect(dealerFrames(BLACKJACK_SHOE, "dealerPeeked")).toEqual(frames);
  });

  it("shows the back on both sides of the hole card", () => {
    expect(new Set(frames.map(({ hole }) => hole.layer))).toEqual(
      new Set([BACK_LAYER]),
    );
  });

  it("puts both cards back exactly where they were", () => {
    expect(frames.at(-1)).toEqual(resting);
  });

  it("keeps both cards out of the felt", () => {
    expect(lowestOverFelt(frames)).toBeGreaterThan(0);
  });

  it("keeps the two cards out of each other", () => {
    expect(closest(frames)).toBeGreaterThan(0);
  });

  it("moves nothing in instant mode", () => {
    const table = messageTable([SEAT], NO_BLACKJACK_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive(table.snapshot(), 0);
    timeline.setInstant("reducedMotion", true, 0);

    timeline.receive(table.bet(), 0);

    expect([
      timeline.advance(0),
      timeline.frameFor("dealer:0")?.pose,
      timeline.frameFor("dealer:1")?.pose,
    ]).toEqual([false, resting.upcard.pose, resting.hole.pose]);
  });
});

describe("the hole card's reveal", () => {
  const frames = dealerFrames(BLACKJACK_SHOE, "holeCardRevealed");

  it("keeps both cards out of the felt", () => {
    expect(lowestOverFelt(frames)).toBeGreaterThan(0);
  });

  it("keeps the two cards out of each other", () => {
    expect(closest(frames)).toBeGreaterThan(0);
  });

  it("never holds the hole card in the air", () => {
    const heights = frames.map(({ hole }) => hole.pose.y);
    const top = heights.indexOf(Math.max(...heights));
    const ground = heights[0] ?? 0;
    const hanging = heights
      .slice(1, top - 2)
      .filter(
        (height, index) =>
          height > ground + 0.1 && height - (heights[index] ?? 0) < STOPPED,
      );

    expect(hanging).toEqual([]);
  });
});
