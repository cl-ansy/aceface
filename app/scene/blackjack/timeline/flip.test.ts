import { describe, expect, it } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import {
  FLIP_LIFT_MS,
  FLIP_MS,
  FLIP_SETTLE_MS,
} from "@/scene/blackjack/timeline/timing";
import { BACK_LAYER, cardLayerIndex } from "@/scene/common/meshes/cards";

const SEAT = 3;
// Seat 3 is dealt 10-6 against the dealer's 7 up and 8 in the hole.
const HOLE_CARD = "C8";
const STAND_SHOE: Hand = ["ST", "D7", "H6", HOLE_CARD, "SK"];
const DEALT_MS = 60_000;
const FLIP_MIDPOINT_MS = FLIP_LIFT_MS + FLIP_MS / 2;
const FLIP_END_MS = FLIP_LIFT_MS + FLIP_MS + FLIP_SETTLE_MS;

/** A timeline with the deal landed and the seat's stand just received at DEALT_MS. */
function standing() {
  const table = messageTable([SEAT], STAND_SHOE);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  timeline.receive(table.bet(), 0);
  timeline.advance(DEALT_MS);
  const stand = table.act({ type: "stand" });
  timeline.receive(stand, DEALT_MS);
  return { timeline, stand };
}

function revealSeq(message: TableMessage): number {
  const reveal =
    message.kind === "update"
      ? message.events.find((event) => event.type === "holeCardRevealed")
      : undefined;
  if (reveal === undefined) {
    throw new Error("The stand revealed no hole card");
  }
  return reveal.seq;
}

describe("the hole card flip", () => {
  it("shows the back until the middle of the turn", () => {
    const { timeline } = standing();

    timeline.advance(DEALT_MS + FLIP_MIDPOINT_MS - 1);

    expect(timeline.frameFor("dealer:1")?.layer).toBe(BACK_LAYER);
  });

  it("shows the face from the middle of the turn", () => {
    const { timeline } = standing();

    timeline.advance(DEALT_MS + FLIP_MIDPOINT_MS);

    expect(timeline.frameFor("dealer:1")?.layer).toBe(
      cardLayerIndex(HOLE_CARD),
    );
  });

  it("is halfway over in the middle of the turn", () => {
    const { timeline } = standing();
    timeline.advance(DEALT_MS);
    const faceDown = timeline.frameFor("dealer:1")?.pose.roll ?? 0;
    timeline.advance(DEALT_MS + FLIP_END_MS);
    const faceUp = timeline.frameFor("dealer:1")?.pose.roll ?? 0;
    const { timeline: turning } = standing();

    turning.advance(DEALT_MS + FLIP_MIDPOINT_MS);

    expect(turning.frameFor("dealer:1")?.pose.roll).toBeCloseTo(
      (faceDown + faceUp) / 2,
    );
  });

  it("is off the felt in the middle of the turn", () => {
    const { timeline } = standing();
    timeline.advance(DEALT_MS);
    const restingY = timeline.frameFor("dealer:1")?.pose.y ?? 0;

    timeline.advance(DEALT_MS + FLIP_MIDPOINT_MS);

    expect(timeline.frameFor("dealer:1")?.pose.y).toBeGreaterThan(
      restingY + 0.4,
    );
  });

  it("shows the reveal only once the flip ends", () => {
    const { timeline, stand } = standing();
    timeline.advance(DEALT_MS + FLIP_END_MS - 1);
    const before = timeline.displayedSeq();

    timeline.advance(DEALT_MS + FLIP_END_MS);

    expect([before < revealSeq(stand), timeline.displayedSeq()]).toEqual([
      true,
      revealSeq(stand),
    ]);
  });
});
