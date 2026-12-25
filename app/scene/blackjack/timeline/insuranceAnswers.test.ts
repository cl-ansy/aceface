import { describe, expect, it } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import { insuranceChipKey } from "@/scene/blackjack/layout";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";

const INSURED = 1;
const DECLINING = 2;
const BET_CENTS = 2000;
// Seat 1 gets 10-6, seat 2 9-7 and the dealer an ace up with an 8 in the hole.
const ACE_UP_SHOE: Hand = ["ST", "S9", "HA", "H6", "D7", "C8"];
const LATER_MS = 60_000;

describe("insurance one seat takes and another declines", () => {
  it("stands in its box after the peek", () => {
    const table = messageTable([INSURED, DECLINING], ACE_UP_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    const messages = [
      table.snapshot(),
      table.act({ type: "bet", amountCents: BET_CENTS }, INSURED),
      table.act({ type: "bet", amountCents: BET_CENTS }, DECLINING),
      table.act({ type: "insurance", take: true }, INSURED),
      table.act({ type: "insurance", take: false }, DECLINING),
    ];

    messages.forEach((message, index) => {
      timeline.receive(message, index * LATER_MS);
      timeline.advance((index + 1) * LATER_MS);
    });

    expect(timeline.frameFor(insuranceChipKey(INSURED, 0))?.visible).toBe(true);
  });
});
