import { expect, it } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import { onOwnClock } from "@/connection/blackjack";
import { messageTable } from "@/scene/blackjack/timeline/testing";

const AHEAD_MS = 5000;
const SEAT = 3;
// 18 against the dealer's 17.
const SHOE: Hand = ["ST", "D7", "S8", "CT"];

it("leaves when the round ended on the table's clock, in the view and its event alike", () => {
  const table = messageTable([SEAT], SHOE);
  table.bet();
  const ended = table.act({ type: "stand" });
  const endedAt = ended.view.lastRoundEndedAt;

  const moved = onOwnClock({ ...ended, sentAt: 0 }, AHEAD_MS);

  expect(moved).toMatchObject({
    view: { lastRoundEndedAt: endedAt },
    events: expect.arrayContaining([
      expect.objectContaining({ type: "roundEnded", endedAt }),
    ]),
  });
});
