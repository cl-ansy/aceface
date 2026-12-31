import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicView } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/blackjack";
import { handAnchors, sitAnchorKey } from "@/scene/blackjack/badges/anchors";
import { cardLayout } from "@/scene/blackjack/pieces/layout";
import type { CardKey } from "@/scene/blackjack/pieces/layout";
import type { InstanceFrame } from "@/scene/common/timeline/instancePool";
import { RESULTS_HOLD_MS } from "@/scene/common/timeline/resultsHold";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { CHIP_MS, COLLECT_MS } from "@/scene/blackjack/timeline/timing";

const YOU = 3;
const OTHER = 5;
const FRAME_MS = 10;
const LANDED_MS = 10_000;
/** Longer than the last card takes to leave. */
const CLEARED_MS = 2000;
const MARKER_CENTS = 100_000;

const ALL_CARDS: ReadonlyArray<CardKey> = [
  "dealer:0",
  "dealer:1",
  "hand:0:0",
  "hand:0:1",
];
// Two rounds, with every hand 18 against the dealer's 17.
const ONE_SEAT_SHOE: Hand = ["ST", "D7", "S8", "CT", "HT", "C7", "H8", "DT"];
// prettier-ignore
const TWO_SEAT_SHOE: Hand = [
  "ST", "HT", "D7", "S8", "H8", "CT",
  "DT", "CT", "C7", "D8", "C8", "ST",
];

type Table = ReturnType<typeof messageTable>;

/** The scene as the demand frameloop runs it: a frame only once something asks for one, and none in a hidden tab. */
function scene(
  seats: ReadonlyArray<SeatNumber>,
  joinedAt?: (table: Table) => TableMessage,
) {
  const table = messageTable(
    seats,
    seats.length === 1 ? ONE_SEAT_SHOE : TWO_SEAT_SHOE,
  );
  let needsFrame = false;
  let isHidden = false;
  const frames: Array<ReadonlyArray<InstanceFrame>> = [];
  const timeline = createTimeline({
    onWake: () => {
      needsFrame = true;
    },
  });
  const run = (ms: number) => {
    for (let ranMs = 0; ranMs < ms; ranMs += FRAME_MS) {
      vi.advanceTimersByTime(FRAME_MS);
      if (needsFrame && !isHidden) {
        needsFrame = timeline.advance(performance.now());
        frames.push(timeline.changedInstances());
      }
    }
  };
  const receive = (message: TableMessage) =>
    timeline.receive(message, performance.now());
  const cards = () =>
    ALL_CARDS.filter((key) => timeline.frameFor(key) !== undefined);
  receive(joinedAt?.(table) ?? table.snapshot());
  return {
    table,
    timeline,
    run,
    receive,
    cards,
    /** What each frame rendered so far changed. */
    frames,
    hide(on: boolean) {
      isHidden = on;
      timeline.setInstant("hidden", on, performance.now());
    },
    /** Runs until the scene has shown everything sent. */
    runUntilLanded(seq: number) {
      const startedAt = performance.now();
      while (timeline.displayedSeq() < seq) {
        run(FRAME_MS);
        if (performance.now() - startedAt > LANDED_MS) {
          throw new Error(`Event ${seq} never landed`);
        }
      }
      return performance.now() - startedAt;
    },
  };
}

/** A round whose results have landed this moment. */
function roundOver(seats: ReadonlyArray<SeatNumber> = [YOU]) {
  const played = scene(seats);
  for (const seat of seats) {
    played.receive(played.table.bet(seat));
  }
  played.run(LANDED_MS);
  let last = played.table.snapshot();
  for (const seat of seats) {
    last = played.table.act({ type: "stand" }, seat);
    played.receive(last);
  }
  played.runUntilLanded(last.view.seq);
  return played;
}

/** A round whose cards have just started to leave. */
function clearing(seats?: ReadonlyArray<SeatNumber>) {
  const played = roundOver(seats);
  played.run(RESULTS_HOLD_MS + COLLECT_MS / 2);
  return played;
}

function cleared(seats?: ReadonlyArray<SeatNumber>) {
  const played = roundOver(seats);
  played.run(RESULTS_HOLD_MS + CLEARED_MS);
  return played;
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "performance"],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a finished round", () => {
  it("stays on the table while its results are read", () => {
    const { run, cards } = roundOver();

    run(RESULTS_HOLD_MS - FRAME_MS);

    expect(cards()).toEqual(ALL_CARDS);
  });

  it("leaves the table after that", () => {
    const { cards } = cleared();

    expect(cards()).toEqual([]);
  });

  it("takes its totals and results with it as the cards set off", () => {
    const { timeline } = clearing();

    expect(timeline.displayed()?.lastRound).toBeNull();
  });

  it("renders nothing while it waits", () => {
    const { run, frames } = roundOver();
    run(LANDED_MS / 100);
    const before = frames.length;

    run(RESULTS_HOLD_MS / 2);

    expect(frames).toHaveLength(before);
  });

  it("stops rendering once it's gone", () => {
    const { run, frames } = cleared();
    const before = frames.length;

    run(LANDED_MS);

    expect(frames).toHaveLength(before);
  });

  it("leaves the last event shown as it was", () => {
    const { timeline, table } = cleared();

    expect(timeline.displayedSeq()).toBe(table.snapshot().view.seq);
  });

  it("leaves every chip where it was", () => {
    const { frames, run } = roundOver([YOU, OTHER]);
    run(FRAME_MS);
    const before = frames.length;

    run(RESULTS_HOLD_MS + CLEARED_MS);

    const moved = frames
      .slice(before)
      .flat()
      .filter(({ piece }) => piece === "chip");
    expect(moved).toEqual([]);
  });

  it("gives an empty seat's Sit button the middle of its box back", () => {
    const { table, receive, run, timeline } = roundOver([YOU, OTHER]);
    receive(table.act({ type: "leave" }, OTHER));

    run(RESULTS_HOLD_MS + CLEARED_MS);

    const shown = timeline.displayed();
    const empty = publicView(messageTable([YOU], []).snapshot().view);
    expect(shown && handAnchors(shown).get(sitAnchorKey(OTHER))).toEqual(
      handAnchors(empty).get(sitAnchorKey(OTHER)),
    );
  });
});

describe("what happens around the clearing", () => {
  it.each([
    ["while the results are read", roundOver],
    ["while the cards leave", clearing],
    ["once they've left", cleared],
  ])("shows another seat's bet without a wait %s", (_when, start) => {
    const { table, receive, runUntilLanded } = start([YOU, OTHER]);
    const bet = table.bet(OTHER);
    receive(bet);

    expect(runUntilLanded(bet.view.seq)).toBeLessThanOrEqual(
      CHIP_MS + 2 * FRAME_MS,
    );
  });

  it("shows a withdrawal without a wait", () => {
    const { table, receive, run, runUntilLanded } = roundOver([YOU, OTHER]);
    receive(table.bet(OTHER));
    run(RESULTS_HOLD_MS + FRAME_MS);
    const withdrawal = table.act({ type: "withdrawBet" }, OTHER);
    receive(withdrawal);

    expect(runUntilLanded(withdrawal.view.seq)).toBeLessThanOrEqual(
      CHIP_MS + 2 * FRAME_MS,
    );
  });

  it.each<[string, (table: Table) => TableMessage]>([
    ["leave", (table) => table.act({ type: "leave" }, OTHER)],
    ["marker", (table) => table.credit(MARKER_CENTS)],
  ])("shows a %s as fast as with no cards leaving", (_what, change) => {
    const landedMs = [clearing, cleared].map((start) => {
      const { table, receive, runUntilLanded } = start([YOU, OTHER]);
      const message = change(table);
      receive(message);
      return runUntilLanded(message.view.seq);
    });

    expect(landedMs[0]).toBe(landedMs[1]);
  });

  it("clears on time though a bet is still landing", () => {
    const { table, receive, run, timeline } = roundOver([YOU, OTHER]);
    run(RESULTS_HOLD_MS - CHIP_MS / 2);
    receive(table.bet(OTHER));

    run(CHIP_MS / 2 + 2 * FRAME_MS);

    expect(timeline.displayed()?.lastRound).toBeNull();
  });

  it("keeps the old round off the table as a bet from before then lands", () => {
    const { table, receive, run, timeline } = roundOver([YOU, OTHER]);
    run(RESULTS_HOLD_MS - CHIP_MS / 2);
    receive(table.bet(OTHER));

    run(CLEARED_MS);

    expect(timeline.displayed()?.lastRound).toBeNull();
  });

  it("doesn't bring the cards back with a later bet", () => {
    const { table, receive, run, cards } = cleared([YOU, OTHER]);
    receive(table.bet(OTHER));

    run(CHIP_MS / 2);

    expect(cards()).toEqual([]);
  });
});

describe("the next round", () => {
  it("lands no later when it locks while the cards leave", () => {
    const waited = [0, RESULTS_HOLD_MS + COLLECT_MS / 2].map((waitMs) => {
      const { table, receive, run, runUntilLanded } = roundOver();
      run(waitMs);
      const bet = table.bet();
      receive(bet);
      return runUntilLanded(bet.view.seq);
    });

    expect(waited[1]).toBeLessThanOrEqual(waited[0] ?? 0);
  });

  it("deals nothing until the old cards have left", () => {
    const { table, receive, run, frames } = roundOver();
    run(RESULTS_HOLD_MS + FRAME_MS);
    receive(table.bet());

    run(LANDED_MS);

    const shown = new Set<number>();
    const crowds = frames.map((frame) => {
      for (const { piece, slot, visible } of frame) {
        if (piece === "card") {
          shown[visible ? "add" : "delete"](slot);
        }
      }
      return shown.size;
    });
    // Two hands of two cards, the shoe's and the discards' top one.
    expect(Math.max(...crowds)).toBe(6);
  });

  it.each([
    ["before", 0],
    ["during", RESULTS_HOLD_MS + COLLECT_MS / 2],
    ["after", RESULTS_HOLD_MS + CLEARED_MS],
  ])("keeps its own cards when it locks %s the clearing", (_when, waitMs) => {
    const { table, receive, run, timeline } = roundOver();
    run(waitMs);
    const bet = table.bet();
    receive(bet);

    run(LANDED_MS + RESULTS_HOLD_MS);

    const dealt = [...cardLayout(publicView(bet.view)).keys()];
    expect(dealt.filter((key) => !timeline.frameFor(key))).toEqual([]);
  });

  it.each([
    ["before", roundOver],
    ["after", cleared],
  ])("stays as long, having locked %s the clearing", (_when, start) => {
    const { table, receive, run, runUntilLanded, cards } = start();
    receive(table.bet());
    run(LANDED_MS);
    const stand = table.act({ type: "stand" });
    receive(stand);
    runUntilLanded(stand.view.seq);

    run(RESULTS_HOLD_MS - FRAME_MS);

    expect(cards()).toEqual(ALL_CARDS);
  });
});

/** A snapshot of a table whose last round ended this long ago, or it doesn't know when. */
function endedAgo(ageMs: number | null) {
  return (table: Table): TableMessage => {
    table.bet();
    const { view } = table.act({ type: "stand" });
    const lastRoundEndedAt = ageMs === null ? null : performance.now() - ageMs;
    return { kind: "snapshot", view: { ...view, lastRoundEndedAt } };
  };
}

const PAST_HOLD_MS = 1000;
const LEFT_MS = 2000;
const SLEPT_MS = 3_600_000;

describe("joining a table", () => {
  it.each([
    ["ended longer ago than the hold", RESULTS_HOLD_MS + PAST_HOLD_MS],
    ["ended at a time the table doesn't know", null],
  ])("has no round that %s", (_when, ageMs) => {
    const { timeline, cards } = scene([YOU], endedAgo(ageMs));

    expect([cards(), timeline.displayed()?.lastRound]).toEqual([[], null]);
  });

  it("moves nothing off the table for an old round", () => {
    const { timeline } = scene([YOU], endedAgo(LANDED_MS));

    expect(timeline.advance(performance.now())).toBe(false);
  });

  it("shows a round for what's left of its hold", () => {
    const { run, cards } = scene([YOU], endedAgo(RESULTS_HOLD_MS - LEFT_MS));

    run(LEFT_MS - FRAME_MS);

    expect(cards()).toEqual(ALL_CARDS);
  });

  it("clears it after that", () => {
    const { run, cards } = scene([YOU], endedAgo(RESULTS_HOLD_MS - LEFT_MS));

    run(LEFT_MS + CLEARED_MS);

    expect(cards()).toEqual([]);
  });

  it("has no round that came due while the table's models loaded", () => {
    const joined = endedAgo(RESULTS_HOLD_MS - LEFT_MS);
    const { timeline } = scene([YOU], joined);
    vi.advanceTimersByTime(LEFT_MS);

    const isMoving = timeline.advance(performance.now());

    expect([
      isMoving,
      ALL_CARDS.filter((key) => timeline.frameFor(key)),
    ]).toEqual([false, []]);
  });

  it("has no round that came due in a hidden tab", () => {
    const joined = endedAgo(RESULTS_HOLD_MS - LEFT_MS);
    const { hide, run, timeline } = scene([YOU], joined);
    hide(true);
    run(LEFT_MS);
    hide(false);

    const isMoving = timeline.advance(performance.now());

    expect([isMoving, timeline.displayed()?.lastRound]).toEqual([false, null]);
  });

  it("holds the next round in full", () => {
    const { table, receive, run, runUntilLanded, cards } = scene(
      [YOU],
      endedAgo(LANDED_MS),
    );
    receive(table.bet());
    run(LANDED_MS);
    const stand = table.act({ type: "stand" });
    receive(stand);
    runUntilLanded(stand.view.seq);

    run(RESULTS_HOLD_MS - FRAME_MS);

    expect(cards()).toEqual(ALL_CARDS);
  });
});

describe("a reconnect to a finished round", () => {
  it("keeps a round that's been cleared off the table", () => {
    const { table, receive, cards } = cleared();

    receive(table.snapshot());

    expect(cards()).toEqual([]);
  });

  it("doesn't bring back cards on their way out", () => {
    const { table, receive, cards } = clearing();

    receive(table.snapshot());

    expect(cards()).toEqual([]);
  });

  it("doesn't start the wait again", () => {
    const { table, receive, run, cards } = roundOver();
    run(RESULTS_HOLD_MS / 2);
    receive(table.snapshot());

    run(RESULTS_HOLD_MS / 2 + CLEARED_MS);

    expect(cards()).toEqual([]);
  });

  it("keeps a cleared round off the table after a sleep that stopped performance.now()", () => {
    const { table, timeline, cards } = cleared();
    const now = performance.now();

    timeline.receive(table.snapshot(), now, now + SLEPT_MS);

    expect(cards()).toEqual([]);
  });

  it("doesn't start the wait again after one", () => {
    const { table, timeline, run, cards } = roundOver();
    run(RESULTS_HOLD_MS / 2);
    const now = performance.now();
    timeline.receive(table.snapshot(), now, now + SLEPT_MS);

    run(RESULTS_HOLD_MS / 2 + CLEARED_MS);

    expect(cards()).toEqual([]);
  });

  it("shows a round that ended while the link was down", () => {
    const { table, receive, run, cards } = cleared();
    table.bet();
    table.act({ type: "stand" });
    receive(table.snapshot());

    run(RESULTS_HOLD_MS - FRAME_MS);

    expect(cards()).toEqual(ALL_CARDS);
  });
});

it("leaves no timer for a finished round once the table is left", () => {
  const { timeline, run } = roundOver();
  run(FRAME_MS);
  const before = vi.getTimerCount();

  timeline.close();

  expect([before, vi.getTimerCount()]).toEqual([1, 0]);
});

describe("a finished round without motion", () => {
  it("is cleared while the tab is hidden", () => {
    const { hide, run, cards } = roundOver();
    hide(true);

    run(RESULTS_HOLD_MS);

    expect(cards()).toEqual([]);
  });

  it("is gone when a tab the browser froze comes back", () => {
    const { timeline, hide, cards } = roundOver();
    hide(true);

    timeline.setInstant("hidden", false, performance.now() + LANDED_MS);

    expect(cards()).toEqual([]);
  });

  it("goes at once with reduced motion", () => {
    const { timeline, run, cards } = roundOver();
    timeline.setInstant("reducedMotion", true, performance.now());

    run(RESULTS_HOLD_MS);

    expect([cards(), timeline.advance(performance.now())]).toEqual([[], false]);
  });

  it("stays as long with reduced motion", () => {
    const { timeline, run, cards } = roundOver();
    timeline.setInstant("reducedMotion", true, performance.now());

    run(RESULTS_HOLD_MS - 2 * FRAME_MS);

    expect(cards()).toEqual(ALL_CARDS);
  });
});

function endedWhileHidden() {
  const played = scene([YOU]);
  played.hide(true);
  played.receive(played.table.bet());
  played.receive(played.table.act({ type: "stand" }));
  return played;
}

describe("a round that ends in a hidden tab", () => {
  it("is still there on return", () => {
    const { hide, run, cards } = endedWhileHidden();
    run(RESULTS_HOLD_MS + CLEARED_MS);

    hide(false);
    run(RESULTS_HOLD_MS - FRAME_MS);

    expect(cards()).toEqual(ALL_CARDS);
  });

  it("is cleared after that", () => {
    const { hide, run, cards } = endedWhileHidden();
    run(RESULTS_HOLD_MS + CLEARED_MS);

    hide(false);
    run(RESULTS_HOLD_MS + CLEARED_MS);

    expect(cards()).toEqual([]);
  });
});

it("waits again when the timer wakes the scene early", () => {
  const { timeline, run } = roundOver();
  run(FRAME_MS);
  vi.advanceTimersToNextTimer();

  timeline.advance(performance.now() - FRAME_MS);

  expect(vi.getTimerCount()).toBe(1);
});

it("asks for a frame when a tab comes back to a round that's due to go", () => {
  const { table } = roundOver();
  const onWake = vi.fn<() => void>();
  const timeline = createTimeline({ onWake });
  timeline.receive(table.snapshot(), performance.now());
  timeline.advance(performance.now());
  timeline.setInstant("hidden", true, performance.now());
  onWake.mockClear();

  timeline.setInstant("hidden", false, performance.now() + LANDED_MS);

  expect(onWake).toHaveBeenCalledOnce();
});
