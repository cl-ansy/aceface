import { describe, expect, it } from "vitest";

import { SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber } from "@aceface/engine/blackjack";
import type { CardName } from "@aceface/engine";

import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";

const ONE_SEAT: ReadonlyArray<SeatNumber> = [3];
const SETTLED_MS = 60_000;
const FRAME_MS = 1;
// Every hand is 18, and the dealer has 9 in the hole.
const FIRST_CARDS: ReadonlyArray<CardName> = ["ST", "HT", "CT", "DT"];
const SECOND_CARDS: ReadonlyArray<CardName> = ["S8", "H8", "C8", "D8"];

function dealOf(seats: ReadonlyArray<SeatNumber>, upcard: CardName): Hand {
  const cards = (from: ReadonlyArray<CardName>) =>
    seats.flatMap((_, index) => from[index % from.length] ?? []);
  return [...cards(FIRST_CARDS), upcard, ...cards(SECOND_CARDS), "C9"];
}

type DealOptions = {
  readonly rounds?: number;
  /** Between two seats' bets in the last round. */
  readonly betGapMs?: number;
};

/**
 * How long after the last bet the table opens the round, and how long the
 * scene takes to show everything up to there.
 */
function lastDeal(
  seats: ReadonlyArray<SeatNumber>,
  upcard: CardName,
  { rounds = 1, betGapMs = SETTLED_MS }: DealOptions = {},
): { allowedMs: number; playedMs: number } {
  const deal = dealOf(seats, upcard);
  const table = messageTable(
    seats,
    Array.from({ length: rounds }, () => deal).flat(),
  );
  const timeline = createTimeline({ onWake: () => undefined });
  let now = 0;
  const show = (
    message: ReturnType<typeof table.snapshot>,
    waitMs = SETTLED_MS,
  ) => {
    now += waitMs;
    timeline.advance(now);
    timeline.receive(message, now);
    return message.view;
  };
  show(table.snapshot());
  for (let round = 1; round < rounds; round += 1) {
    seats.forEach((seat) => show(table.bet(seat)));
    seats.forEach((seat) => show(table.act({ type: "stand" }, seat)));
  }
  const view = seats
    .map((seat, index) =>
      show(table.bet(seat), index === 0 ? SETTLED_MS : betGapMs),
    )
    .at(-1);
  const opensAt = view?.round?.opensAt;
  if (view === undefined || typeof opensAt !== "number") {
    throw new Error("The last bet opened no window");
  }
  let playedMs = 0;
  while (timeline.displayedSeq() < view.seq) {
    playedMs += FRAME_MS;
    timeline.advance(now + playedMs);
  }
  // messageTable takes every bet at time 0.
  return { allowedMs: opensAt, playedMs };
}

describe.each([
  ["one seat", ONE_SEAT],
  ["seven seats", SEAT_NUMBERS],
])("the engine's allowance for a deal to %s", (_, seats) => {
  it.each<[string, CardName, DealOptions]>([
    ["a first deal", "D7", {}],
    ["a deal the dealer peeks after", "DK", {}],
    ["a deal that offers insurance", "DA", {}],
    ["a deal that clears the last round's cards", "D7", { rounds: 2 }],
    [
      "a deal that clears them after bets that all come at once",
      "D7",
      { rounds: 2, betGapMs: 0 },
    ],
    ["bets that all come at once", "D7", { betGapMs: 0 }],
    ["bets 100 ms apart", "D7", { betGapMs: 100 }],
  ])("covers what the scene plays for %s", (_name, upcard, options) => {
    const { allowedMs, playedMs } = lastDeal(seats, upcard, options);

    expect(allowedMs).toBeGreaterThanOrEqual(playedMs);
  });
});
