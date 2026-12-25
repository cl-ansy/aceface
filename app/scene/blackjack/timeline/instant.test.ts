import { describe, expect, it } from "vitest";

import { publicView, SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { cardLayout } from "@/scene/blackjack/pieces/layout";
import { bindMotionPreferences } from "@/scene/blackjack/timeline/motionPreferences";
import type { MotionWindow } from "@/scene/blackjack/timeline/motionPreferences";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import { DEAL_MS } from "@/scene/blackjack/timeline/timing";

const SEAT = 3;
// Seat 3 is dealt 10-6 against the dealer's 7 up, and the next card is a king.
const ONE_SEAT_SHOE: Hand = ["ST", "D7", "H6", "C8", "SK"];
// Seven first cards, then the dealer's 7 up, so the deal needs no peek.
const SEVEN_SEAT_SHOE: Hand = ["H2", "H3", "H4", "H5", "H6", "S2", "S3", "D7"];
const DEAL_UNDER_WAY_MS = 1000;
/** The replay page's default step. */
const REPLAY_STEP_MS = 1500;
// Four seats' first cards, the dealer's 7 up, their second cards, the hole
// card, then the first hit.
const FOUR_SEAT_SHOE: Hand = [
  "H2",
  "H3",
  "H4",
  "H5",
  "D7",
  "S2",
  "S3",
  "S4",
  "S5",
  "C8",
  "D2",
];
const ALL_LANDED_MS = 60_000;

function startedTimeline(
  seats: Parameters<typeof messageTable>[0],
  shoe: Hand,
) {
  const table = messageTable(seats, shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  timeline.advance(0);
  return { table, timeline };
}

function layoutPoses(timeline: Timeline, message: TableMessage) {
  const layout = cardLayout(publicView(message.view));
  return {
    shown: new Map(
      [...layout.keys()].map((key) => [key, timeline.frameFor(key)?.pose]),
    ),
    targets: new Map([...layout].map(([key, { pose }]) => [key, pose])),
  };
}

function stubWindow(reducedMotion: boolean) {
  const visibilityListeners = new Set<() => void>();
  const mediaListeners = new Set<() => void>();
  const media = {
    matches: reducedMotion,
    addEventListener: (_type: string, listener: () => void) => {
      mediaListeners.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      mediaListeners.delete(listener);
    },
    change(matches: boolean) {
      media.matches = matches;
      for (const listener of mediaListeners) {
        listener();
      }
    },
  };
  const document: MotionWindow["document"] & {
    visibilityState: DocumentVisibilityState;
  } = {
    visibilityState: "visible",
    addEventListener: (_type: string, listener: () => void) => {
      visibilityListeners.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      visibilityListeners.delete(listener);
    },
  };
  return {
    win: { document, matchMedia: () => media } satisfies MotionWindow,
    media,
    hide() {
      document.visibilityState = "hidden";
      for (const listener of visibilityListeners) {
        listener();
      }
    },
  };
}

describe("instant mode", () => {
  it("lands every event of an update at once", () => {
    const { table, timeline } = startedTimeline([SEAT], ONE_SEAT_SHOE);
    timeline.setInstant("reducedMotion", true, 0);
    const bet = table.bet();

    timeline.receive(bet, 0);

    expect([timeline.displayedSeq(), timeline.advance(0)]).toEqual([
      bet.view.seq,
      false,
    ]);
  });

  it("lands every card at its slot when the tab hides mid-deal", () => {
    const { table, timeline } = startedTimeline([SEAT], ONE_SEAT_SHOE);
    const bet = table.bet();
    timeline.receive(bet, 0);
    timeline.advance(DEAL_MS / 2);

    timeline.setInstant("hidden", true, DEAL_MS / 2);
    timeline.advance(DEAL_MS / 2);

    const { shown, targets } = layoutPoses(timeline, bet);
    expect(shown).toEqual(targets);
  });

  it("lands a card drawn when the tab hides with its whole jitter", () => {
    const { table, timeline } = startedTimeline([SEAT], ONE_SEAT_SHOE);
    const played = startedTimeline([SEAT], ONE_SEAT_SHOE);
    timeline.receive(table.bet(), 0);
    played.timeline.receive(played.table.bet(), 0);
    played.timeline.advance(ALL_LANDED_MS);
    timeline.advance(DEAL_MS / 2);

    timeline.setInstant("hidden", true, DEAL_MS / 2);
    timeline.advance(DEAL_MS / 2);

    expect(timeline.frameFor("hand:0:0")?.jitter).toEqual(
      played.timeline.frameFor("hand:0:0")?.jitter,
    );
  });

  it("keeps landing updates at once while reduced motion is on", () => {
    const { table, timeline } = startedTimeline([SEAT], ONE_SEAT_SHOE);
    timeline.setInstant("reducedMotion", true, 0);
    timeline.receive(table.bet(), 0);
    const hit = table.act({ type: "hit" });

    timeline.receive(hit, 10);
    timeline.advance(10);

    const { shown, targets } = layoutPoses(timeline, hit);
    expect(shown).toEqual(targets);
  });

  it("animates again once reduced motion is off", () => {
    const { table, timeline } = startedTimeline([SEAT], ONE_SEAT_SHOE);
    timeline.setInstant("reducedMotion", true, 0);
    timeline.receive(table.bet(), 0);
    timeline.setInstant("reducedMotion", false, 0);
    const hit = table.act({ type: "hit" });

    timeline.receive(hit, 10);
    timeline.advance(10);

    const { shown, targets } = layoutPoses(timeline, hit);
    expect(shown).not.toEqual(targets);
  });
});

function sevenSeatDeal() {
  const started = startedTimeline(SEAT_NUMBERS, SEVEN_SEAT_SHOE);
  for (const seat of SEAT_NUMBERS.slice(0, -1)) {
    started.timeline.receive(started.table.bet(seat), 0);
  }
  const deal = started.table.bet(7);
  started.timeline.receive(deal, 0);
  return { ...started, deal };
}

describe("the backlog", () => {
  it("keeps a four-seat deal playing when an action follows a replay step later", () => {
    const seats: ReadonlyArray<SeatNumber> = [1, 2, 3, 4];
    const table = messageTable(seats, FOUR_SEAT_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive(table.snapshot(), 0);
    let deal = table.snapshot();
    let now = 0;
    for (const seat of seats) {
      now += REPLAY_STEP_MS;
      timeline.advance(now);
      deal = table.bet(seat);
      timeline.receive(deal, now);
    }
    now += REPLAY_STEP_MS;
    timeline.advance(now);

    timeline.receive(table.act({ type: "hit" }, 1), now);
    timeline.advance(now);

    expect(timeline.frameFor("hand:3:1")?.pose).not.toEqual(
      cardLayout(publicView(deal.view)).get("hand:3:1")?.pose,
    );
  });

  it("lands an earlier deal still queued past the limit", () => {
    const { table, timeline, deal } = sevenSeatDeal();
    timeline.advance(DEAL_UNDER_WAY_MS);

    timeline.receive(table.act({ type: "hit" }, 1), DEAL_UNDER_WAY_MS);
    timeline.advance(DEAL_UNDER_WAY_MS);

    expect(timeline.frameFor("dealer:1")?.pose).toEqual(
      cardLayout(publicView(deal.view)).get("dealer:1")?.pose,
    );
  });

  it("still animates the update that flushed the backlog", () => {
    const { table, timeline } = sevenSeatDeal();
    timeline.advance(DEAL_UNDER_WAY_MS);
    const hit = table.act({ type: "hit" }, 1);

    timeline.receive(hit, DEAL_UNDER_WAY_MS);
    timeline.advance(DEAL_UNDER_WAY_MS);

    expect(timeline.frameFor("hand:0:2")?.pose).not.toEqual(
      cardLayout(publicView(hit.view)).get("hand:0:2")?.pose,
    );
  });
});

describe("bindMotionPreferences", () => {
  it("plays instantly when reduced motion is already preferred", () => {
    const timeline = createTimeline({ onWake: () => undefined });

    bindMotionPreferences(timeline, stubWindow(true).win);

    expect(timeline.isInstant()).toBe(true);
  });

  it("follows a change to the reduced motion preference", () => {
    const timeline = createTimeline({ onWake: () => undefined });
    const { win, media } = stubWindow(true);
    bindMotionPreferences(timeline, win);

    media.change(false);

    expect(timeline.isInstant()).toBe(false);
  });

  it("plays instantly while the tab is hidden", () => {
    const timeline = createTimeline({ onWake: () => undefined });
    const stub = stubWindow(false);
    bindMotionPreferences(timeline, stub.win);

    stub.hide();

    expect(timeline.isInstant()).toBe(true);
  });

  it("stops following once cleaned up", () => {
    const timeline = createTimeline({ onWake: () => undefined });
    const { win, media } = stubWindow(false);
    const cleanup = bindMotionPreferences(timeline, win);

    cleanup();
    media.change(true);

    expect(timeline.isInstant()).toBe(false);
  });
});
