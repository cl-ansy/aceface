import { describe, expect, it } from "vitest";

import type { Hand, SeatNumber } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/blackjack";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";

const SEATS: ReadonlyArray<SeatNumber> = [2, 3, 4];
const ROUNDS = 3;
// Every hand is 18, and the dealer turns over 16 and draws to 21.
const ROUND_CARDS: Hand = [
  "ST",
  "HT",
  "CT",
  "D7",
  "S8",
  "H8",
  "C8",
  "C9",
  "D5",
];
const FRAME_MS = 10;
const SETTLED_MS = 60_000;

/** The discards shown each frame, from the last stand of a round until the next deal is down, with every bet for it made `betsAfterMs` after that stand. */
function discardsShown(betsAfterMs: number): ReadonlyArray<number> {
  const table = messageTable(
    SEATS,
    Array.from({ length: ROUNDS }, () => ROUND_CARDS).flat(),
  );
  const timeline = createTimeline({ onWake: () => undefined });
  let now = 0;
  const show = (message: TableMessage) => {
    now += SETTLED_MS;
    timeline.advance(now);
    timeline.receive(message, now);
  };
  show(table.snapshot());
  for (let round = 0; round < ROUNDS; round += 1) {
    SEATS.forEach((seat) => show(table.bet(seat)));
    SEATS.forEach((seat) => show(table.act({ type: "stand" }, seat)));
  }

  const shown: Array<number> = [];
  const play = (ms: number) => {
    for (const end = now + ms; now < end; now += FRAME_MS) {
      timeline.advance(now);
      shown.push(timeline.cardBlocks().blocks[3]?.cards ?? 0);
    }
  };
  play(betsAfterMs);
  SEATS.forEach((seat) => timeline.receive(table.bet(seat), now));
  play(SETTLED_MS);
  return shown;
}

describe("the discards as the next bets lock", () => {
  it.each([
    ["while the dealer still plays", 300],
    ["while the results are read", 5000],
  ])("only grow, a card at a time, %s", (_when, betsAfterMs) => {
    const shown = discardsShown(betsAfterMs);

    const steps = shown
      .slice(1)
      .map((count, index) => count - (shown[index] ?? 0));
    expect(new Set(steps)).toEqual(new Set([0, 1]));
  });
});
