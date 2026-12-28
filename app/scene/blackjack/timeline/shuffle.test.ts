import { describe, expect, it } from "vitest";

import { SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/blackjack";
import { SHOE_POSE } from "@/scene/blackjack/pieces/layout";
import { isFaceDown } from "@/scene/common/meshes/pose";
import type { CardBlock } from "@/scene/blackjack/pieces/shoeStackBody";
import {
  shuffleFrame,
  shuffleLength,
} from "@/scene/blackjack/timeline/shuffle";
import type { ShufflePlan } from "@/scene/blackjack/timeline/shuffle";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import { MID_ROUND_SHUFFLE_MS } from "@/scene/blackjack/timeline/timing";

const FRAME_MS = 10;
const SETTLED_MS = 60_000;
/** Longer than anything one update queues takes to play. */
const ALL_PLAYED_MS = 20_000;
const YOU: SeatNumber = 3;

const ONE_DECK: ShufflePlan = {
  leftInShoe: 20,
  cardCount: 52,
  inFrontOfCut: 26,
};
const SIX_DECKS: ShufflePlan = {
  leftInShoe: 70,
  cardCount: 312,
  inFrontOfCut: 234,
};
const EMPTY_SHOE: ShufflePlan = {
  leftInShoe: 0,
  cardCount: 32,
  inFrontOfCut: null,
};
const PLANS = [
  ["one deck", ONE_DECK],
  ["six decks", SIX_DECKS],
  ["a shoe that ran out", EMPTY_SHOE],
] as const;

function frames(plan: ShufflePlan) {
  return Array.from(
    { length: Math.floor(shuffleLength(plan) / FRAME_MS) + 1 },
    (_, index) => shuffleFrame(plan, index * FRAME_MS),
  );
}

function blocksOf(
  body: Pick<ReturnType<typeof shuffleFrame>, "blocks">,
): ReadonlyArray<CardBlock> {
  return body.blocks.filter((block) => block !== null);
}

describe.each(PLANS)("a shuffle of %s", (_, plan) => {
  it("keeps every card face down", () => {
    const poses = frames(plan).flatMap((frame) => [
      ...blocksOf(frame).map(({ front }) => front),
      ...frame.loose,
    ]);

    expect(poses.filter((pose) => !isFaceDown(pose))).toEqual([]);
  });
});

// Every hand stands, so 7 seats use 16 cards a round, more than half a deck in two.
const HALF_DECK = { deckCount: 1, penetration: 0.5 } as const;

type Table = ReturnType<typeof messageTable>;

function hasEvent(message: TableMessage, type: string): boolean {
  return (
    message.kind === "update" &&
    message.events.some((event) => event.type === type)
  );
}

/** Stands every hand of a round until the table asks for bets again. Returns the last message. */
function standAll(
  table: Table,
  seats: ReadonlyArray<SeatNumber>,
  start: TableMessage,
  show: (message: TableMessage) => void,
): TableMessage {
  let message = start;
  for (const seat of seats) {
    if (message.view.phase === "playing") {
      message = table.act({ type: "stand" }, seat);
      show(message);
    }
  }
  return message;
}

/** A timeline at the moment the results land of the round that brought the cut card out. */
function cutCardRound(seats: ReadonlyArray<SeatNumber> = [YOU]) {
  const table = messageTable(seats, [], { rules: HALF_DECK });
  const timeline = createTimeline({ onWake: () => undefined });
  let now = 0;
  const show = (message: TableMessage) => {
    now += SETTLED_MS;
    timeline.advance(now);
    timeline.receive(message, now);
  };
  show(table.snapshot());
  let last = table.snapshot();
  while (!hasEvent(last, "shoeShuffled")) {
    for (const seat of seats) {
      last = table.bet(seat);
      show(last);
    }
    last = standAll(table, seats, last, show);
  }
  while (timeline.displayedSeq() < last.view.seq) {
    now += FRAME_MS;
    timeline.advance(now);
  }
  return { table, timeline, now, last };
}

/** How long until `done`, a frame at a time. */
function msUntil(
  timeline: Timeline,
  now: number,
  done: (ms: number) => boolean,
): number {
  let ms = 0;
  while (!done(ms)) {
    ms += FRAME_MS;
    timeline.advance(now + ms);
    if (ms > SETTLED_MS) {
      throw new Error("It never came");
    }
  }
  return ms;
}

type ShufflePlay = { readonly startMs: number; lengthMs: number };

/** Every shuffle shown until all that's queued has played: when it starts, and for how long it shows. */
function shufflesShown(
  timeline: Timeline,
  now: number,
): ReadonlyArray<ShufflePlay> {
  const shown: Array<ShufflePlay> = [];
  let current: ShufflePlay | null = null;
  msUntil(timeline, now, (ms) => {
    if (timeline.shuffle() === null) {
      current = null;
    } else if (current === null) {
      current = { startMs: ms, lengthMs: FRAME_MS };
      shown.push(current);
    } else {
      current.lengthMs += FRAME_MS;
    }
    return ms > ALL_PLAYED_MS;
  });
  return shown;
}

describe("the shuffle between rounds", () => {
  it("plays once the round's results have landed, with nothing waiting for it", () => {
    const { timeline, last } = cutCardRound();

    expect([timeline.displayedSeq(), timeline.shuffle() !== null]).toEqual([
      last.view.seq,
      true,
    ]);
  });

  it("stops asking for frames once it's over", () => {
    const { timeline, now } = cutCardRound();

    expect(timeline.advance(now + shuffleLength(ONE_DECK))).toBe(false);
  });

  it("frees every card it drew", () => {
    const { timeline, now } = cutCardRound();
    // The shoe's front card is all that's left once the round is cleared.
    timeline.advance(now + SETTLED_MS);
    timeline.advance(now + 2 * SETTLED_MS);

    expect(timeline.slotCount("card")).toBe(1);
  });

  it("stands the full shoe at once in instant mode", () => {
    const { timeline, now, last } = cutCardRound();

    timeline.setInstant("hidden", true, now);
    timeline.advance(now);

    expect([
      timeline.shuffle(),
      timeline.frameFor("shoe")?.pose,
      timeline.displayed()?.shoe.remaining,
    ]).toEqual([null, SHOE_POSE, last.view.shoe.remaining]);
  });

  it("stands the full shoe at once after a reconnect", () => {
    const { timeline, table, now } = cutCardRound();

    timeline.receive(table.snapshot(), now);
    timeline.advance(now);

    expect([timeline.shuffle(), timeline.frameFor("shoe")?.pose]).toEqual([
      null,
      SHOE_POSE,
    ]);
  });
});

describe("a bet placed as the round ends", () => {
  it.each<[string, ReadonlyArray<SeatNumber>]>([
    ["one seat", [YOU]],
    ["seven seats", SEAT_NUMBERS],
  ])("is dealt on time at a table of %s", (_, seats) => {
    const { table, timeline, now } = cutCardRound(seats);
    let deal = table.snapshot();
    for (const seat of seats) {
      deal = table.bet(seat);
      timeline.receive(deal, now);
    }

    const ms = msUntil(
      timeline,
      now,
      () => timeline.displayedSeq() >= deal.view.seq,
    );

    expect(ms).toBeLessThanOrEqual(deal.view.round?.opensAt ?? 0);
  });
});

// docs/scenarios/one-deck-shoe-runs-out.json's shoe, but first base takes every card left.
const RUN_OUT_SHOE: Hand = [
  "HT",
  "HJ",
  "HQ",
  "HK",
  "ST",
  "SJ",
  "SQ",
  "S9",
  "SK",
  "CT",
  "CJ",
  "CQ",
  "CK",
  "DT",
  "DJ",
  "DQ",
  "DK",
  "H9",
  "C9",
  "D9",
  "H8",
  "S8",
  "C8",
  "D8",
  "H7",
  "S7",
  "C7",
  "D7",
  "H6",
  "S6",
  "C6",
  "HA",
  "H2",
  "S2",
  "C2",
  "D2",
  "H3",
  "S3",
  "C3",
  "D6",
  "D3",
  "H4",
  "S4",
  "C4",
  "D4",
  "H5",
  "S5",
  "C5",
  "SA",
  "CA",
  "DA",
  "D5",
];

/** Two rounds of seven standing hands leave 20 cards in a one-deck shoe, the third deals 16 of them, and first base hits the rest. */
function emptyShoe() {
  const table = messageTable(SEAT_NUMBERS, RUN_OUT_SHOE, {
    rules: { deckCount: 1 },
  });
  const timeline = createTimeline({ onWake: () => undefined });
  let now = 0;
  const show = (message: TableMessage) => {
    now += SETTLED_MS;
    timeline.advance(now);
    timeline.receive(message, now);
  };
  let last = table.snapshot();
  show(last);
  for (let round = 0; round < 3; round += 1) {
    for (const seat of SEAT_NUMBERS) {
      last = table.bet(seat);
      show(last);
    }
    if (round < 2) {
      last = standAll(table, SEAT_NUMBERS, last, show);
    }
  }
  while (last.view.shoe.remaining > 0) {
    last = table.act({ type: "hit" }, 1);
    show(last);
  }
  return { table, timeline, last, show, now: () => now };
}

/** Everyone stands once the shoe is empty, so the dealer's draw and the round's end each bring a shuffle, in one update. */
function dealerRunsOut() {
  const { table, timeline, last, show, now } = emptyShoe();
  standAll(table, SEAT_NUMBERS, last, show);
  return { table, timeline, now: now() };
}

describe("a shoe that runs out mid-round", () => {
  it("shuffles for the dealer's draw and again as the round ends", () => {
    const { timeline, now } = dealerRunsOut();

    const lengths = shufflesShown(timeline, now).map(
      ({ lengthMs }) => lengthMs,
    );

    expect(lengths).toHaveLength(2);
    expect(
      Math.abs((lengths[0] ?? 0) - MID_ROUND_SHUFFLE_MS),
    ).toBeLessThanOrEqual(FRAME_MS);
    expect(
      Math.abs((lengths[1] ?? 0) - shuffleLength(ONE_DECK)),
    ).toBeLessThanOrEqual(FRAME_MS);
  });
});

describe("a table's first shoe", () => {
  it("stands ready for someone joining", () => {
    const table = messageTable([YOU], []);
    const timeline = createTimeline({ onWake: () => undefined });

    timeline.receive(table.snapshot(), 0);
    timeline.advance(0);

    expect(timeline.shuffle()).toBeNull();
  });

  it("goes in without a shuffle when it's the first event seen", () => {
    const { view } = messageTable([YOU], []).snapshot();
    const empty = { ...view, shoe: { ...view.shoe, remaining: 0 } };
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive({ kind: "snapshot", view: empty }, 0);

    timeline.receive(
      {
        kind: "update",
        view: { ...view, seq: view.seq + 1 },
        events: [
          {
            type: "shoeShuffled",
            seq: view.seq + 1,
            cardCount: view.shoe.remaining,
          },
        ],
      },
      0,
    );
    timeline.advance(0);

    expect([timeline.shuffle(), timeline.frameFor("shoe")?.visible]).toEqual([
      null,
      true,
    ]);
  });
});
