import { describe, expect, it } from "vitest";

import { publicView } from "@aceface/engine/blackjack";
import type { Hand } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { cardLayout, DISCARD_POSE, SHOE_POSE } from "@/scene/blackjack/layout";
import { NO_JITTER } from "@/scene/blackjack/pose";
import {
  DRAWN_POSE,
  PULLED_POSE,
} from "@/scene/blackjack/timeline/choreography";
import type { CardKey } from "@/scene/blackjack/layout";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { easeOutCubic } from "@/scene/blackjack/timeline/tracks";
import type {
  InstanceFrame,
  Timeline,
} from "@/scene/blackjack/timeline/timeline";
import {
  CHIP_MS,
  COLLECT_MS,
  DEAL_DRAW_MS,
  DEAL_HOLD_MS,
  DEAL_PULL_MS,
  DEAL_RISE_MS,
  DEAL_MS,
  DEAL_STAGGER_MS,
  DEAL_TURN_MS,
  SLIDE_MS,
} from "@/scene/blackjack/timeline/timing";

const SEAT = 3;
// Seat 3 is dealt 10-6 against the dealer's 7 up, and the next card is a king.
const BUST_SHOE: Hand = ["ST", "D7", "H6", "C8", "SK"];
// Seat 3 is dealt a pair of eights.
const PAIR_SHOE: Hand = ["S8", "D7", "H8", "C9", "H2", "D3"];
const LATER_MS = 60_000;
const MISSING_HAND = 99;
/** A bet's chips slide into the box before the deal starts. */
const DEAL_START_MS = CHIP_MS;
/** The first card dealt, pulled onto the felt. */
const PULLED_MS = DEAL_START_MS + DEAL_DRAW_MS + DEAL_PULL_MS;
/** The first card dealt, setting off for its slot after its beat on the felt. */
const SET_OFF_MS = PULLED_MS + DEAL_HOLD_MS;
/** The first card dealt, over its slot, before it drops onto it. */
const TRAVELLED_MS = SET_OFF_MS + DEAL_RISE_MS + DEAL_TURN_MS;

function startedTimeline(shoeTop: Hand) {
  const table = messageTable([SEAT], shoeTop);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  timeline.advance(0);
  return { table, timeline };
}

function targetOf(message: TableMessage, key: CardKey) {
  return cardLayout(publicView(message.view)).get(key)?.pose;
}

function poseAt(timeline: Timeline, key: CardKey, now: number) {
  timeline.advance(now);
  return timeline.frameFor(key)?.pose;
}

function jitterAt(timeline: Timeline, key: CardKey, now: number) {
  timeline.advance(now);
  return timeline.frameFor(key)?.jitter;
}

/** A card's roll at every step of its deal, before `landsAt`. */
function rollsOf(
  timeline: Timeline,
  key: CardKey,
  landsAt: number,
): ReadonlyArray<number> {
  const rolls: Array<number> = [];
  for (let now = 0; now < landsAt; now += 5) {
    timeline.advance(now);
    const frame = timeline.frameFor(key);
    if (frame?.visible) {
      rolls.push(frame.pose.roll);
    }
  }
  return rolls;
}

/** Advances in small steps and keeps each slot's latest frame. */
function playTo(
  timeline: Timeline,
  from: number,
  to: number,
): Map<number, InstanceFrame> {
  const frames = new Map<number, InstanceFrame>();
  for (let now = from; now <= to; now += 10) {
    timeline.advance(now);
    for (const frame of timeline.changedInstances()) {
      frames.set(frame.slot, frame);
    }
  }
  return frames;
}

describe("createTimeline", () => {
  it("keeps a dealt card off its slot until the deal has played", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    const bet = table.bet();

    timeline.receive(bet, 1000);

    expect(
      poseAt(timeline, "hand:0:0", 1000 + DEAL_START_MS + DEAL_MS - 1),
    ).not.toEqual(targetOf(bet, "hand:0:0"));
  });

  it("lands a dealt card on its slot once the deal has played", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    const bet = table.bet();

    timeline.receive(bet, 1000);

    expect(
      poseAt(timeline, "hand:0:0", 1000 + DEAL_START_MS + DEAL_MS),
    ).toEqual(targetOf(bet, "hand:0:0"));
  });

  it("starts the next deal a stagger after the one before", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    const bet = table.bet();

    timeline.receive(bet, 0);

    // The dealer's upcard is the second card out.
    expect([
      poseAt(
        timeline,
        "dealer:0",
        DEAL_START_MS + DEAL_STAGGER_MS + DEAL_MS - 1,
      ),
      poseAt(timeline, "dealer:0", DEAL_START_MS + DEAL_STAGGER_MS + DEAL_MS),
    ]).toEqual([
      expect.not.objectContaining(targetOf(bet, "dealer:0")),
      targetOf(bet, "dealer:0"),
    ]);
  });

  it("lands the first card before the second", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    const bet = table.bet();

    timeline.receive(bet, 0);

    expect([
      poseAt(timeline, "hand:0:0", DEAL_START_MS + DEAL_MS),
      poseAt(timeline, "dealer:0", DEAL_START_MS + DEAL_MS),
    ]).toEqual([
      targetOf(bet, "hand:0:0"),
      expect.not.objectContaining(targetOf(bet, "dealer:0")),
    ]);
  });

  it("shows a bust only once its card has landed", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    timeline.advance(LATER_MS);
    const hit = table.act({ type: "hit" });
    const bustSeq =
      hit.kind === "update"
        ? hit.events.find((event) => event.type === "handBusted")?.seq
        : undefined;

    timeline.receive(hit, LATER_MS);
    timeline.advance(LATER_MS + DEAL_MS - 1);
    const before = timeline.displayedSeq();
    timeline.advance(LATER_MS + DEAL_MS);

    expect([
      before < (bustSeq ?? 0),
      timeline.displayedSeq() >= (bustSeq ?? 0),
    ]).toEqual([true, true]);
  });

  it("starts an update that arrives after the table went quiet at its arrival", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    timeline.advance(LATER_MS);
    const hit = table.act({ type: "hit" });

    timeline.receive(hit, LATER_MS * 2);

    expect(
      poseAt(timeline, "hand:0:2", LATER_MS * 2 + DEAL_MS - 1),
    ).not.toEqual(targetOf(hit, "hand:0:2"));
  });

  it("places every card at its target when a snapshot arrives mid-deal", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    timeline.advance(DEAL_MS / 2);
    const snapshot = table.snapshot();

    timeline.receive(snapshot, DEAL_MS / 2);
    timeline.advance(DEAL_MS / 2);

    const layout = cardLayout(publicView(snapshot.view));
    expect(
      new Map(
        [...layout.keys()].map((key) => [key, timeline.frameFor(key)?.pose]),
      ),
    ).toEqual(new Map([...layout].map(([key, { pose }]) => [key, pose])));
  });

  it("shows a snapshot's view at once", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    const snapshot = table.snapshot();

    timeline.receive(snapshot, 10);

    expect(timeline.displayedSeq()).toBe(snapshot.view.seq);
  });

  it("has nothing moving after a snapshot", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    timeline.receive(table.snapshot(), 10);

    expect(timeline.advance(10)).toBe(false);
  });

  it("slides a split card to its new hand in the same instance", () => {
    const { table, timeline } = startedTimeline(PAIR_SHOE);
    timeline.receive(table.bet(), 0);
    timeline.advance(LATER_MS);
    const slot = timeline.frameFor("hand:0:1")?.slot;
    const split = table.act({ type: "split" });

    timeline.receive(split, LATER_MS);
    timeline.advance(LATER_MS + SLIDE_MS);

    expect(timeline.frameFor("hand:1:0")).toEqual(
      expect.objectContaining({ slot, pose: targetOf(split, "hand:1:0") }),
    );
  });

  it("deals a card from the shoe's front card", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);

    timeline.receive(table.bet(), 0);

    expect(poseAt(timeline, "hand:0:0", DEAL_START_MS)).toEqual(SHOE_POSE);
  });

  it("draws a dealt card out of the shoe's mouth, face down", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);

    timeline.receive(table.bet(), 0);

    expect(poseAt(timeline, "hand:0:0", DEAL_START_MS + DEAL_DRAW_MS)).toEqual(
      DRAWN_POSE,
    );
  });

  it("pulls a drawn card onto the felt", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);

    timeline.receive(table.bet(), 0);

    expect(poseAt(timeline, "hand:0:0", PULLED_MS)).toEqual(PULLED_POSE);
  });

  it("holds a pulled card on the felt for a beat before dealing it", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);

    timeline.receive(table.bet(), 0);

    expect(poseAt(timeline, "hand:0:0", SET_OFF_MS)).toEqual(PULLED_POSE);
  });

  it("keeps the next card in the shoe until the one before is off the felt", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);

    timeline.receive(table.bet(), 0);

    expect(poseAt(timeline, "dealer:0", SET_OFF_MS + DEAL_RISE_MS)).toEqual(
      SHOE_POSE,
    );
  });

  it("turns a face-up card over before it reaches its slot", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    const bet = table.bet();

    timeline.receive(bet, 0);

    expect(poseAt(timeline, "hand:0:0", TRAVELLED_MS)?.roll).toBe(
      targetOf(bet, "hand:0:0")?.roll,
    );
  });

  it("drops a dealt card onto its slot from straight above", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    const bet = table.bet();
    const target = targetOf(bet, "hand:0:0");

    timeline.receive(bet, 0);

    expect(poseAt(timeline, "hand:0:0", TRAVELLED_MS)).toEqual({
      ...target,
      y: expect.toSatisfy((y: number) => y > (target?.y ?? Infinity)),
    });
  });

  it("never turns the hole card face up", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);

    timeline.receive(table.bet(), 0);

    // The hole card is the fourth card out.
    const landsAt = DEAL_START_MS + 3 * DEAL_STAGGER_MS + DEAL_MS;

    expect(
      rollsOf(timeline, "dealer:1", landsAt).every(
        (roll) => Math.cos(roll) < 0,
      ),
    ).toBe(true);
  });

  it("keeps the shoe's next card at the mouth through a deal", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);

    timeline.receive(table.bet(), 0);

    expect(poseAt(timeline, "shoe", DEAL_START_MS + DEAL_MS)).toEqual(
      SHOE_POSE,
    );
  });

  it("collects the last round's cards to the discard when bets lock", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    timeline.receive(table.act({ type: "hit" }), 0);
    timeline.advance(LATER_MS);
    const slot = timeline.frameFor("hand:0:0")?.slot ?? -1;

    timeline.receive(table.bet(), LATER_MS);
    const frames = playTo(
      timeline,
      LATER_MS,
      LATER_MS + DEAL_START_MS + COLLECT_MS - 10,
    );

    expect(frames.get(slot)?.pose.x).toBeCloseTo(DISCARD_POSE.x, 1);
  });

  it("frees a collected card's slot once it lands in the discard", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    timeline.receive(table.act({ type: "hit" }), 0);
    timeline.advance(LATER_MS);
    const slot = timeline.frameFor("hand:0:0")?.slot ?? -1;

    timeline.receive(table.bet(), LATER_MS);
    const frames = playTo(
      timeline,
      LATER_MS,
      LATER_MS + DEAL_START_MS + COLLECT_MS + 100,
    );

    expect(frames.get(slot)?.visible).toBe(false);
  });

  it("stops once everything has landed", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);

    expect([timeline.advance(DEAL_MS), timeline.advance(LATER_MS)]).toEqual([
      true,
      false,
    ]);
  });

  it("changes no frame once it reports nothing moving", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    let stillAt = 0;
    while (timeline.advance(stillAt)) {
      stillAt += 5;
    }

    timeline.advance(LATER_MS);

    expect(timeline.changedInstances()).toEqual([]);
  });

  it("gives a card the same jitter for the same deal", () => {
    const first = startedTimeline(BUST_SHOE);
    const second = startedTimeline(BUST_SHOE);
    first.timeline.receive(first.table.bet(), 0);
    second.timeline.receive(second.table.bet(), 0);

    expect(jitterAt(first.timeline, "hand:0:0", LATER_MS)).toEqual(
      jitterAt(second.timeline, "hand:0:0", LATER_MS),
    );
  });

  it("jitters a dealt card", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);

    timeline.receive(table.bet(), 0);

    expect(jitterAt(timeline, "hand:0:0", LATER_MS)).not.toEqual(NO_JITTER);
  });

  it("pulls a dealt card out of the shoe with no jitter", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);

    timeline.receive(table.bet(), 0);

    expect(jitterAt(timeline, "hand:0:0", SET_OFF_MS)).toEqual(NO_JITTER);
  });

  it("brings a dealt card's jitter in as it travels", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    const midGlide = SET_OFF_MS + (DEAL_RISE_MS + DEAL_TURN_MS) / 2;
    const midJitter = jitterAt(timeline, "hand:0:0", midGlide);
    const whole = jitterAt(timeline, "hand:0:0", LATER_MS) ?? NO_JITTER;
    const share = easeOutCubic(0.5);

    expect(midJitter).toEqual({
      x: expect.closeTo(whole.x * share, 12),
      z: expect.closeTo(whole.z * share, 12),
      yaw: expect.closeTo(whole.yaw * share, 12),
    });
  });

  it("gives a dealt card its whole jitter by the time it's over its slot", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    const glideEnd = TRAVELLED_MS;

    const atGlideEnd = jitterAt(timeline, "hand:0:0", glideEnd);

    expect(atGlideEnd).toEqual(jitterAt(timeline, "hand:0:0", LATER_MS));
  });

  it("resyncs to the update's view when a seq goes missing", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    table.bet();
    const hit = table.act({ type: "hit" });

    timeline.receive(hit, 0);

    expect([timeline.displayedSeq(), timeline.advance(0)]).toEqual([
      hit.view.seq,
      false,
    ]);
  });
});

describe("redrawAll", () => {
  it("reports every card on the next advance", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    timeline.advance(LATER_MS);
    timeline.advance(LATER_MS);

    timeline.redrawAll();
    timeline.advance(LATER_MS);

    expect(timeline.changedInstances()).toHaveLength(
      timeline.slotCount("card") + timeline.slotCount("chip"),
    );
  });

  it("reports an empty slot as hidden", () => {
    const { table, timeline } = startedTimeline(BUST_SHOE);
    timeline.receive(table.bet(), 0);
    timeline.receive(table.act({ type: "hit" }), 0);
    timeline.advance(LATER_MS);
    timeline.receive(table.bet(), LATER_MS);
    timeline.receive(table.act({ type: "stand" }), LATER_MS);
    timeline.advance(LATER_MS * 2);

    timeline.redrawAll();
    timeline.advance(LATER_MS * 2);

    expect(timeline.changedInstances().some((frame) => !frame.visible)).toBe(
      true,
    );
  });
});

/** The bet's update, with a stand on a hand that isn't there ahead of its events. */
function brokenBet() {
  const table = messageTable([SEAT], BUST_SHOE);
  const errors: Array<unknown> = [];
  const timeline = createTimeline({
    onWake: () => undefined,
    onError: (error) => errors.push(error),
  });
  timeline.receive(table.snapshot(), 0);
  const bet = table.bet();
  const events = bet.kind === "update" ? bet.events : [];
  const first = events[0];
  const broken: TableMessage = {
    kind: "update",
    view: bet.view,
    events: first
      ? [
          {
            type: "handStood",
            seat: SEAT,
            hand: MISSING_HAND,
            seq: first.seq,
          },
          ...events.slice(1),
        ]
      : [],
  };
  timeline.receive(broken, 0);
  return { timeline, errors, bet };
}

describe("an update the timeline can't play", () => {
  it("lands the update's view, so the table can go on", () => {
    const { timeline, bet } = brokenBet();

    expect(timeline.displayedSeq()).toBe(bet.view.seq);
  });

  it("reports why it couldn't play the update", () => {
    const { errors } = brokenBet();

    expect(errors).toHaveLength(1);
  });
});
