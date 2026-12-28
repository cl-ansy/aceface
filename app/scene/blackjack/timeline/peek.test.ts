import { describe, expect, it } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/blackjack";
import type { InstanceFrame } from "@/scene/common/timeline/instancePool";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { BACK_LAYER } from "@/scene/common/meshes/cards";

const SEAT = 3;
// Seat 3 is dealt 10-9 against a king up, with a 7 or an ace in the hole.
const NO_BLACKJACK_SHOE: Hand = ["ST", "HK", "D9", "C7"];
const BLACKJACK_SHOE: Hand = ["ST", "HK", "D9", "SA"];
const ACE_UP_SHOE: Hand = ["ST", "HA", "D9", "C7"];
const STEP_MS = 10;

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

/** The dealer's cards through one event of a deal, from the event before's landing to its own. With an ace up, the insurance offer is declined. */
function dealerFrames(
  shoe: Hand,
  type: DealerEvent,
): ReadonlyArray<DealerFrame> {
  const table = messageTable([SEAT], shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  let last = table.bet();
  timeline.receive(last, 0);
  if (last.view.phase === "insurance") {
    last = table.act({ type: "insurance", take: false });
    timeline.receive(last, 0);
  }
  const seq = seqOf(last, type);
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

/** Where each frame draws the two cards, whatever their faces. */
function places(frames: ReadonlyArray<DealerFrame>) {
  return frames.map(({ hole, upcard }) =>
    [hole, upcard].map(({ pose, jitter }) => ({ pose, jitter })),
  );
}

describe("the dealer's peek", () => {
  const frames = dealerFrames(NO_BLACKJACK_SHOE, "dealerPeeked");
  const [resting] = frames;
  if (resting === undefined) {
    throw new Error("The peek showed no frames");
  }

  it("looks the same with a blackjack as without", () => {
    expect(dealerFrames(BLACKJACK_SHOE, "dealerPeeked")).toEqual(frames);
  });

  it("moves an ace as it moves a ten", () => {
    expect(places(dealerFrames(ACE_UP_SHOE, "dealerPeeked"))).toEqual(
      places(frames),
    );
  });

  it("shows the back on both sides of the hole card", () => {
    expect(new Set(frames.map(({ hole }) => hole.layer))).toEqual(
      new Set([BACK_LAYER]),
    );
  });

  it("puts both cards back exactly where they were", () => {
    expect(frames.at(-1)).toEqual(resting);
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
