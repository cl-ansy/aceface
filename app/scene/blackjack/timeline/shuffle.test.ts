import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DECK } from "@aceface/engine";
import { SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/blackjack";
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
import {
  COLLECT_MS,
  MID_ROUND_SHUFFLE_MS,
} from "@/scene/blackjack/timeline/timing";
import { RESULTS_HOLD_MS } from "@/scene/common/timeline/resultsHold";

const FRAME_MS = 10;
const SETTLED_MS = 60_000;
/** Longer than anything one update queues takes to play. */
const ALL_PLAYED_MS = 20_000;
const YOU: SeatNumber = 3;

const ONE_DECK: ShufflePlan = {
  leftInShoe: 20,
  cardCount: 52,
  inFrontOfCut: 26,
  isFreshDeck: false,
};
const SIX_DECKS: ShufflePlan = {
  leftInShoe: 70,
  cardCount: 312,
  inFrontOfCut: 234,
  isFreshDeck: false,
};
const EMPTY_SHOE: ShufflePlan = {
  leftInShoe: 0,
  cardCount: 32,
  inFrontOfCut: null,
  isFreshDeck: false,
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

/** The cards each pile shows: the shoe's and the discards'. */
function piles(timeline: Timeline): { shoe: number; discards: number } {
  const [shoe, , , discards] = timeline.cardBlocks().blocks;
  return { shoe: shoe?.cards ?? 0, discards: discards?.cards ?? 0 };
}

/** The cards a shuffle that's starting has: the shoe's last ones, and those from the discard holder. */
function gathered(timeline: Timeline): number {
  const [left, discards] = timeline.shuffle()?.blocks ?? [];
  return (left?.cards ?? 0) + (discards?.cards ?? 0);
}

/** A round that brought the cut card out, as its shuffle starts, and what the piles showed on the way. */
function cutCardRoundCollected() {
  const played = cutCardRound();
  const { timeline, now } = played;
  const shown: Array<ReturnType<typeof piles>> = [];
  const ms = msUntil(timeline, now, () => {
    if (timeline.shuffle() !== null) {
      return true;
    }
    shown.push(piles(timeline));
    return false;
  });
  return { ...played, now: now + ms, ms, shown };
}

describe("the shuffle between rounds", () => {
  it("waits for the results to be held and the round's cards to be in the discard holder", () => {
    const { ms } = cutCardRoundCollected();

    expect(ms).toBeGreaterThanOrEqual(RESULTS_HOLD_MS + COLLECT_MS);
  });

  it("takes the shoe's last cards and all the discards, the round's included", () => {
    const { timeline, last } = cutCardRoundCollected();

    expect(gathered(timeline)).toBe(last.view.shoe.remaining);
  });

  it("leaves the shoe as it was until it starts", () => {
    const { shown } = cutCardRoundCollected();

    expect(new Set(shown.map(({ shoe }) => shoe)).size).toBe(1);
  });

  it("keeps the cut card out until it starts", () => {
    const { timeline } = cutCardRound();

    expect(timeline.cardBlocks().cutCard).toBeNull();
  });

  it("piles the round's cards up one at a time", () => {
    const { shown } = cutCardRoundCollected();
    const counts = [...new Set(shown.map(({ discards }) => discards))];

    expect(counts).toEqual(counts.map((_, index) => (counts[0] ?? 0) + index));
  });

  it("leaves the discard holder empty", () => {
    const { timeline, now } = cutCardRoundCollected();
    const during = piles(timeline).discards;

    timeline.advance(now + SETTLED_MS);

    expect([during, piles(timeline).discards]).toEqual([0, 0]);
  });

  it("stops asking for frames once it's over", () => {
    const { timeline, now } = cutCardRoundCollected();

    expect(timeline.advance(now + shuffleLength(ONE_DECK))).toBe(false);
  });

  it("frees every card it drew", () => {
    const { timeline, now } = cutCardRoundCollected();
    timeline.advance(now + SETTLED_MS);
    timeline.advance(now + 2 * SETTLED_MS);

    // The shoe's front card is all that's left once the round is cleared.
    expect(timeline.slotCount("card")).toBe(1);
  });

  it("is dropped in instant mode, with the full shoe standing at once", () => {
    const { timeline, now, last } = cutCardRound();

    timeline.setInstant("hidden", true, now);
    timeline.setInstant("hidden", false, now);
    timeline.advance(now);

    expect([piles(timeline), shufflesShown(timeline, now)]).toEqual([
      { shoe: last.view.shoe.remaining, discards: 0 },
      [],
    ]);
  });

  it("is dropped by a reconnect, with the full shoe standing at once", () => {
    const { timeline, table, now, last } = cutCardRound();

    timeline.receive(table.snapshot(), now);
    timeline.advance(now);

    expect([piles(timeline), shufflesShown(timeline, now)]).toEqual([
      { shoe: last.view.shoe.remaining, discards: 0 },
      [],
    ]);
  });
});

describe("leaving the table while a shuffle waits", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("leaves no timer", () => {
    const { timeline } = cutCardRound();
    const before = vi.getTimerCount();

    timeline.close();

    expect([before, vi.getTimerCount()]).toEqual([1, 0]);
  });
});

/** Bets at every seat `waitMs` after the results landed, so the bets lock. */
function nextDeal(seats: ReadonlyArray<SeatNumber>, waitMs: number) {
  const { table, timeline, now: landedAt } = cutCardRound(seats);
  let now = landedAt;
  for (const end = now + waitMs; now < end; now += FRAME_MS) {
    timeline.advance(now);
  }
  let deal = table.snapshot();
  for (const seat of seats) {
    deal = table.bet(seat);
    timeline.receive(deal, now);
  }
  return { timeline, now, deal };
}

describe("bets that lock before the shuffle is over", () => {
  it.each([
    ["while the results are read", 0],
    ["while the cards leave", RESULTS_HOLD_MS + COLLECT_MS / 2],
    ["as the shuffle plays", RESULTS_HOLD_MS + 2 * COLLECT_MS],
  ])("are dealt no more than a shuffle late %s", (_when, waitMs) => {
    const { timeline, now, deal } = nextDeal(SEAT_NUMBERS, waitMs);

    const ms = msUntil(
      timeline,
      now,
      () => timeline.displayedSeq() >= deal.view.seq,
    );

    expect(ms).toBeLessThanOrEqual(
      (deal.view.round?.opensAt ?? 0) + MID_ROUND_SHUFFLE_MS,
    );
  });

  it("put the last round's cards in the discard holder before the shuffle takes them", () => {
    const { timeline, now, deal } = nextDeal([YOU], 0);

    msUntil(timeline, now, () => timeline.shuffle() !== null);

    expect(gathered(timeline)).toBe(deal.view.rules.deckCount * DECK.length);
  });

  it("deal nothing until the cards are in and shuffled", () => {
    const { timeline, now } = nextDeal([YOU], 0);

    const ms = msUntil(
      timeline,
      now,
      () => timeline.frameFor("hand:0:0")?.visible === true,
    );

    expect(ms).toBeGreaterThanOrEqual(COLLECT_MS + MID_ROUND_SHUFFLE_MS);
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
