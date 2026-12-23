import { describe, expect, it } from "vitest";

import { publicView, SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { Hand, PublicView } from "@aceface/engine/blackjack";

import { TABLE } from "@/lib/table";
import { cardLayout } from "@/scene/blackjack/layout";
import { peekerModel } from "@/scene/blackjack/peekerTesting";
import type { Pose } from "@/scene/blackjack/pose";
import {
  EXTREME_JITTERS,
  messageTable,
} from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { RESULTS_HOLD_MS } from "@/scene/blackjack/timeline/timing";

// Seven first cards, then the dealer's 7 up, so the deal needs no peek. Every
// player's second card makes 20 or less, and the dealer has 17.
// prettier-ignore
const SEVEN_SEAT_SHOE: Hand = [
  "HT", "ST", "DT", "CT", "HJ", "SJ", "DJ", "D7",
  "H8", "S8", "D8", "C8", "H9", "S9", "D9", "CK",
];
// The most cards a dealer can take, when they hit soft 17.
const LONGEST_DEALER_HAND: Hand = [
  ...Array.from({ length: 7 }, () => "HA" as const),
  "H5",
  ...Array.from({ length: 5 }, () => "HA" as const),
];
const STEP_MS = 10;
const LANDED_MS = 20_000;
/** Longer than a seven-seat round's last card takes to leave. */
const CLEARED_MS = 4000;
/** The rack's flat rim, which runs toward the players from its troughs' end. */
const RACK_RIM_Z = -1.788;

const peeker = await peekerModel();

/** The nearest any of these poses comes to the peeker, at any jitter. */
function nearest(poses: ReadonlyArray<Pose>): number {
  return poses
    .flatMap((pose) =>
      EXTREME_JITTERS.map((jitter) => peeker.clearance({ pose, jitter })),
    )
    .reduce((low, clearance) => Math.min(low, clearance), Infinity);
}

/** A seven-seat round, with every pose its cards take on the way in and to the discard. */
function sevenSeatRound(): {
  readonly view: PublicView;
  readonly dealt: ReadonlyArray<Pose>;
  readonly discarded: ReadonlyArray<Pose>;
} {
  const table = messageTable(SEAT_NUMBERS, SEVEN_SEAT_SHOE);
  const timeline = createTimeline({ onWake: () => undefined });
  let now = 0;
  function posesFor(ms: number): ReadonlyArray<Pose> {
    const poses: Array<Pose> = [];
    for (const end = now + ms; now < end; now += STEP_MS) {
      timeline.advance(now);
      for (const frame of timeline.changedInstances()) {
        if (frame.piece === "card" && frame.visible) {
          poses.push(frame.pose);
        }
      }
    }
    return poses;
  }

  timeline.receive(table.snapshot(), now);
  for (const seat of SEAT_NUMBERS) {
    timeline.receive(table.bet(seat), now);
  }
  const view = publicView(table.snapshot().view);
  const dealt = posesFor(LANDED_MS);
  for (const seat of SEAT_NUMBERS) {
    timeline.receive(table.act({ type: "stand" }, seat), now);
  }
  while (timeline.displayedSeq() < table.snapshot().view.seq) {
    posesFor(STEP_MS);
  }
  const discarded = posesFor(RESULTS_HOLD_MS + CLEARED_MS);
  return { view, dealt, discarded };
}

function withDealerHand(view: PublicView, dealer: Hand): PublicView {
  if (view.round === null) {
    throw new Error("No round is being played");
  }
  return { ...view, round: { ...view.round, dealer } };
}

describe("the peeker", () => {
  const round = sevenSeatRound();
  const nearestDealt = nearest(round.dealt);
  const nearestDiscarded = nearest(round.discarded);

  it("stands clear of the chip rack's rim", () => {
    expect(TABLE.peeker.z - TABLE.peeker.depth / 2).toBeGreaterThan(RACK_RIM_Z);
  });

  it("stands clear of the longest dealer hand", () => {
    const longestHand = withDealerHand(round.view, LONGEST_DEALER_HAND);
    const resting = [...cardLayout(longestHand).values()].map(
      ({ pose }) => pose,
    );

    expect(nearest(resting)).toBe(Infinity);
  });

  it("is passed over by dealt cards, so the check below holds them", () => {
    expect(nearestDealt).toBeLessThan(Infinity);
  });

  it("is never touched by a card of a seven-seat deal", () => {
    expect(nearestDealt).toBeGreaterThan(0);
  });

  it("is passed over on the way to the discard, so the check below holds it", () => {
    expect(nearestDiscarded).toBeLessThan(Infinity);
  });

  it("is never touched by a card on its way to the discard", () => {
    expect(nearestDiscarded).toBeGreaterThan(0);
  });
});
