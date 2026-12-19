import { describe, expect, it } from "vitest";

import { publicView } from "@game/blackjack/project";
import type { Hand } from "@game/blackjack/state";

import type { TableMessage } from "@/connection/TableConnection";
import {
  chipDenomination,
  chipLayerIndex,
  chipStack,
} from "@/scene/blackjack/chips";
import { chipLayout, trayPose } from "@/scene/blackjack/layout";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type {
  InstanceFrame,
  Timeline,
} from "@/scene/blackjack/timeline/timeline";

const SEAT = 3;
const OTHER_SEAT = 4;
const LATER_MS = 60_000;
const STEP_MS = 10;
const BET_CENTS = 1200;
// 10-6 against the dealer's 7 up and 8 in the hole, then a king.
const TEN_SIX_SHOE: Hand = ["ST", "D7", "H6", "C8", "SK"];
// 10-6 against an ace up, with an 8 in the hole.
const ACE_UP_SHOE: Hand = ["ST", "HA", "H6", "C8"];

function chipKeys(message: TableMessage): ReadonlyArray<string> {
  return [...chipLayout(publicView(message.view)).keys()];
}

/** A one-seat table with BET_CENTS bet and the deal landed. */
function dealt(shoe: Hand) {
  const table = messageTable([SEAT], shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  timeline.receive(table.act({ type: "bet", amountCents: BET_CENTS }), 0);
  timeline.advance(LATER_MS);
  return { table, timeline };
}

/** Every chip frame from `from` to `to`, in order, a step apart. */
function chipFrames(
  timeline: Timeline,
  from: number,
  to: number,
): ReadonlyArray<ReadonlyArray<InstanceFrame>> {
  const steps: Array<ReadonlyArray<InstanceFrame>> = [];
  for (let now = from; now <= to; now += STEP_MS) {
    timeline.advance(now);
    steps.push(
      timeline.changedInstances().filter(({ piece }) => piece === "chip"),
    );
  }
  return steps;
}

/** The most chips shown at once over the steps. */
function mostChipsShown(
  steps: ReadonlyArray<ReadonlyArray<InstanceFrame>>,
): number {
  const visible = new Map<number, boolean>();
  let most = 0;
  for (const frames of steps) {
    for (const frame of frames) {
      visible.set(frame.slot, frame.visible);
    }
    most = Math.max(most, [...visible.values()].filter(Boolean).length);
  }
  return most;
}

describe("chipLayout", () => {
  it("keeps a seat's stack where it is when bets lock", () => {
    const table = messageTable([SEAT, OTHER_SEAT], TEN_SIX_SHOE);
    const betting = chipLayout(publicView(table.bet(SEAT).view));

    const locked = chipLayout(publicView(table.bet(OTHER_SEAT).view));

    expect([...locked].filter(([key]) => betting.has(key))).toEqual([
      ...betting,
    ]);
  });

  it("adds an insurance stack once insurance is taken", () => {
    const table = messageTable([SEAT], ACE_UP_SHOE);
    const offered = table.act({ type: "bet", amountCents: BET_CENTS });

    const closed = table.act({ type: "insurance", take: true });

    expect([
      chipKeys(offered).some((key) => key.startsWith("insurance:")),
      chipKeys(closed).some((key) => key.startsWith("insurance:")),
    ]).toEqual([false, true]);
  });
});

describe("chips through the timeline", () => {
  it("sends a lost hand's chips into their own denomination's trough", () => {
    const { table, timeline } = dealt(TEN_SIX_SHOE);
    const bet = timeline.frameFor(`stack:${SEAT}:0:0`);
    const betSlot = bet?.slot;

    timeline.receive(table.act({ type: "hit" }), LATER_MS);
    const steps = chipFrames(timeline, LATER_MS, LATER_MS * 2);

    const lastShown = steps
      .flat()
      .filter((frame) => frame.slot === betSlot && frame.visible)
      .at(-1);
    // The slot frees as the chip arrives, so its last frame is a step short.
    const tray = trayPose(chipDenomination(bet?.layer ?? -1), 0);
    expect(
      Math.hypot(
        (lastShown?.pose.x ?? 0) - tray.x,
        (lastShown?.pose.z ?? 0) - tray.z,
      ),
    ).toBeLessThan(0.05);
  });

  it("frees a lost hand's chip slots once they reach the tray", () => {
    const { table, timeline } = dealt(TEN_SIX_SHOE);

    timeline.receive(table.act({ type: "hit" }), LATER_MS);
    timeline.advance(LATER_MS * 2);

    expect(timeline.slotCount("chip")).toBe(0);
  });

  it("pays a won hand a stack worth its net beside the bet", () => {
    const { table, timeline } = dealt(TEN_SIX_SHOE);
    const bet = chipStack(BET_CENTS);

    timeline.receive(table.act({ type: "stand" }), LATER_MS);
    const steps = chipFrames(timeline, LATER_MS, LATER_MS * 2);

    // An even-money win pays the bet again.
    expect(mostChipsShown(steps)).toBe(bet.length * 2);
  });

  it("pays in the net's denominations", () => {
    const { table, timeline } = dealt(TEN_SIX_SHOE);
    const betSlots = new Set(
      [0, 1, 2].map(
        (index) => timeline.frameFor(`stack:${SEAT}:0:${index}`)?.slot,
      ),
    );

    timeline.receive(table.act({ type: "stand" }), LATER_MS);
    const payoutLayers = new Set(
      chipFrames(timeline, LATER_MS, LATER_MS * 2)
        .flat()
        .filter((frame) => frame.visible && !betSlots.has(frame.slot))
        .map((frame) => frame.layer),
    );

    expect(payoutLayers).toEqual(
      new Set(chipStack(BET_CENTS).map(chipLayerIndex)),
    );
  });

  it("brings a bet's chips in from the rail before the deal", () => {
    const table = messageTable([SEAT], TEN_SIX_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive(table.snapshot(), 0);
    const bet = table.act({ type: "bet", amountCents: BET_CENTS });

    timeline.receive(bet, 0);
    timeline.advance(0);

    expect(timeline.frameFor(`stack:${SEAT}:0:0`)?.pose).not.toEqual(
      chipLayout(publicView(bet.view)).get(`stack:${SEAT}:0:0`)?.pose,
    );
  });
});
