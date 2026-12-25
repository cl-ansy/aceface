import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import type { Matrix4 } from "three";

import { SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { TABLE } from "@/lib/table";
import { SHOE_POSE, handCardKey } from "@/scene/blackjack/pieces/layout";
import { isFaceDown } from "@/scene/blackjack/pieces/pose";
import {
  blockMatrix,
  cutCardMatrix,
  shoeBlock,
} from "@/scene/blackjack/pieces/shoeStackBody";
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
import { CARD_LENGTH, CARD_WIDTH } from "@/scene/common/meshes/cards";

const FRAME_MS = 10;
const SETTLED_MS = 60_000;
/** Longer than anything one update queues takes to play. */
const ALL_PLAYED_MS = 20_000;
/** Partway through the riffle of a shuffle between rounds. */
const LATE_BET_MS = 1500;
/** Partway through a mid-round shuffle. */
const MID_SHUFFLE_MS = 300;
/** Near the end of the shuffle for the dealer's draw, when what's queued is short enough not to land at once. */
const DEALER_SHUFFLE_MS = 1700;
const YOU: SeatNumber = 3;
const SIDES = [-1, 1] as const;
const MATRIX_PRECISION = 9;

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

function lowestCorner(block: CardBlock): number {
  const matrix = blockMatrix(block);
  return Math.min(
    ...SIDES.flatMap((x) =>
      SIDES.flatMap((z) =>
        [0, 1].map(
          (y) =>
            new Vector3(
              (x * CARD_WIDTH) / 2,
              y,
              (z * CARD_LENGTH) / 2,
            ).applyMatrix4(matrix).y,
        ),
      ),
    ),
  );
}

function expectSameMatrix(actual: Matrix4, expected: Matrix4) {
  actual.elements.forEach((element, index) => {
    expect(element).toBeCloseTo(
      expected.elements[index] ?? Number.NaN,
      MATRIX_PRECISION,
    );
  });
}

describe.each(PLANS)("a shuffle of %s", (_, plan) => {
  it("starts from the cards left standing in the shoe", () => {
    const { blocks, loose, cutCard } = shuffleFrame(plan, 0);

    expect({ blocks, loose, cutCard }).toEqual({
      blocks: [
        plan.leftInShoe === 0 ? null : shoeBlock(plan.leftInShoe),
        null,
        null,
      ],
      loose: [],
      cutCard: null,
    });
  });

  it("ends with every card standing in the shoe", () => {
    const [shoe, ...others] = shuffleFrame(plan, shuffleLength(plan)).blocks;

    expect(others).toEqual([null, null]);
    expect(shoe?.cards).toBe(plan.cardCount);
    expectSameMatrix(
      blockMatrix(shoe ?? shoeBlock(0)),
      blockMatrix(shoeBlock(plan.cardCount)),
    );
  });

  it("keeps every card face down", () => {
    const poses = frames(plan).flatMap((frame) => [
      ...blocksOf(frame).map(({ front }) => front),
      ...frame.loose,
    ]);

    expect(poses.filter((pose) => !isFaceDown(pose))).toEqual([]);
  });

  it("keeps every block out of the felt", () => {
    const lowest = frames(plan)
      .flatMap(blocksOf)
      .reduce((low, block) => Math.min(low, lowestCorner(block)), Infinity);

    expect(lowest).toBeGreaterThanOrEqual(TABLE.feltY);
  });

  it("never shows more cards than the new shoe holds", () => {
    const most = Math.max(
      ...frames(plan).map((frame) =>
        blocksOf(frame).reduce((sum, { cards }) => sum + cards, 0),
      ),
    );

    expect(most).toBe(plan.cardCount);
  });
});

describe("the cut card in a shuffle", () => {
  it("ends where it stands in the new shoe", () => {
    const { cutCard } = shuffleFrame(SIX_DECKS, shuffleLength(SIX_DECKS));
    const seat = {
      block: shoeBlock(SIX_DECKS.cardCount),
      cardsInFront: 234,
      reveal: cutCard?.reveal ?? 0,
    };

    expectSameMatrix(cutCardMatrix(cutCard ?? seat), cutCardMatrix(seat));
  });

  it("stays out of a shoe that ran out mid-round", () => {
    expect(
      frames(EMPTY_SHOE).filter(({ cutCard }) => cutCard !== null),
    ).toEqual([]);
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

  it("takes its time when nobody bets", () => {
    const { timeline, now } = cutCardRound();

    const ms = msUntil(timeline, now, () => timeline.shuffle() === null);

    expect(ms).toBeCloseTo(shuffleLength(ONE_DECK), -2);
  });

  it("keeps the shoe's front card on the front of its cards", () => {
    const { timeline, now } = cutCardRound();
    const apart: Array<number> = [];
    for (let ms = 0; timeline.shuffle() !== null; ms += FRAME_MS) {
      const block = timeline.shuffle()?.blocks[0] ?? null;
      const front = timeline.frameFor("shoe");
      if (
        front?.visible !== (block !== null) ||
        (block !== null && front.pose !== block.front)
      ) {
        apart.push(ms);
      }
      timeline.advance(now + ms);
    }

    expect(apart).toEqual([]);
  });

  it("leaves the front card standing in the shoe", () => {
    const { timeline, now } = cutCardRound();

    timeline.advance(now + SETTLED_MS);

    expect(timeline.frameFor("shoe")).toMatchObject({
      pose: SHOE_POSE,
      visible: true,
    });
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

  it("finds the shuffle over as its first card leaves the shoe", () => {
    const { table, timeline, now } = cutCardRound();
    const deal = table.bet();
    const firstCard = handCardKey(deal.view.round?.hands[0]?.id ?? 0, 0);
    timeline.receive(deal, now);

    msUntil(
      timeline,
      now,
      () => timeline.frameFor(firstCard)?.visible === true,
    );

    expect(timeline.shuffle()).toBeNull();
  });

  it("speeds the shuffle up from where it had got to", () => {
    const { table, timeline, now } = cutCardRound();
    timeline.advance(now + LATE_BET_MS);
    const reached = timeline.shuffle();

    timeline.receive(table.bet(), now + LATE_BET_MS);
    timeline.advance(now + LATE_BET_MS);

    expect(reached).not.toBeNull();
    expect(timeline.shuffle()).toEqual(reached);
  });

  it("still sees the whole shuffle, only faster", () => {
    const { table, timeline, now } = cutCardRound();
    timeline.receive(table.bet(), now);
    let hasPiles = false;
    let hasCutCard = false;

    msUntil(timeline, now, () => {
      const frame = timeline.shuffle();
      hasPiles ||= (frame?.loose.length ?? 0) > 0;
      hasCutCard ||= (frame?.cutCard ?? null) !== null;
      return frame === null;
    });

    expect([hasPiles, hasCutCard]).toEqual([true, true]);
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

/** First base hits again once the shoe is empty. */
function shoeRunsOut() {
  const { table, timeline, show, now } = emptyShoe();
  const last = table.act({ type: "hit" }, 1);
  show(last);
  return { table, timeline, now: now(), last };
}

/** Everyone stands once the shoe is empty, so the dealer's draw and the round's end each bring a shuffle, in one update. */
function dealerRunsOut() {
  const { table, timeline, last, show, now } = emptyShoe();
  standAll(table, SEAT_NUMBERS, last, show);
  return { table, timeline, now: now() };
}

describe("a shoe that runs out mid-round", () => {
  it("shuffles for as long as the next card waits", () => {
    const { timeline, now } = shoeRunsOut();

    const [shuffle, ...others] = shufflesShown(timeline, now);

    expect(others).toEqual([]);
    expect(
      Math.abs((shuffle?.lengthMs ?? 0) - MID_ROUND_SHUFFLE_MS),
    ).toBeLessThanOrEqual(FRAME_MS);
  });

  it("is quicker than one between rounds", () => {
    expect(MID_ROUND_SHUFFLE_MS).toBeLessThan(shuffleLength(EMPTY_SHOE) / 2);
  });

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

  it("stands no card in the empty shoe before the dealer's draw", () => {
    const { timeline, now } = dealerRunsOut();
    const standing: Array<number> = [];

    msUntil(timeline, now, (ms) => {
      if (timeline.frameFor("shoe")?.visible === true) {
        standing.push(ms);
      }
      return timeline.shuffle() !== null;
    });

    expect(standing).toEqual([]);
  });

  it("finishes its shuffle when the round ends with another meanwhile", () => {
    const { table, timeline, now, last } = shoeRunsOut();
    timeline.advance(now + MID_SHUFFLE_MS);

    standAll(table, SEAT_NUMBERS, last, (message) =>
      timeline.receive(message, now + MID_SHUFFLE_MS),
    );

    const lengths = shufflesShown(timeline, now + MID_SHUFFLE_MS).map(
      ({ lengthMs }) => lengthMs,
    );
    expect(lengths).toHaveLength(2);
    expect(
      Math.abs((lengths[0] ?? 0) - (MID_ROUND_SHUFFLE_MS - MID_SHUFFLE_MS)),
    ).toBeLessThanOrEqual(FRAME_MS);
  });

  it("gets its second shuffle over before a deal queued during the first", () => {
    const { table, timeline, now } = dealerRunsOut();
    timeline.advance(now + DEALER_SHUFFLE_MS);
    const isShuffling = timeline.shuffle() !== null;
    let deal = table.snapshot();
    for (const seat of SEAT_NUMBERS) {
      deal = table.bet(seat);
      timeline.receive(deal, now + DEALER_SHUFFLE_MS);
    }
    const firstCard = handCardKey(deal.view.round?.hands[0]?.id ?? 0, 0);

    msUntil(
      timeline,
      now + DEALER_SHUFFLE_MS,
      () => timeline.frameFor(firstCard)?.visible === true,
    );

    expect([isShuffling, timeline.shuffle()]).toEqual([true, null]);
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
