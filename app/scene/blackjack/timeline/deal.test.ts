import { describe, expect, it } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { FACE_DOWN_REST_Y } from "@/scene/blackjack/pieces/cardRests";
import type { CardKey } from "@/scene/blackjack/pieces/layout";
import {
  clearanceBetween,
  clearanceOver,
  messageTable,
} from "@/scene/blackjack/timeline/testing";
import type { DrawnCard } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { CARD_WIDTH } from "@/scene/common/meshes/cards";

const SEAT = 3;
// Seat 3 gets 2 and 3, the dealer 7 up and 8 in the hole, and seat 3 hits a
// 4 and a 5.
const HITTING_SHOE: Hand = ["H2", "D7", "S3", "C8", "D4", "C5"];
const HITS = 2;
const HAND_CARDS: ReadonlyArray<CardKey> = [
  "hand:0:0",
  "hand:0:1",
  "hand:0:2",
  "hand:0:3",
];
const DEALER_CARDS: ReadonlyArray<CardKey> = ["dealer:0", "dealer:1"];
const STEP_MS = 5;
// Rounding in the matrices: a thousandth of a millimetre.
const TOUCHING = 1e-5;

type Frame = ReadonlyMap<CardKey, DrawnCard>;

/**
 * Every frame of the messages' motion, each message played out before the
 * next arrives, since a backlog past MAX_BACKLOG_MS lands without motion.
 */
function playedFrames(
  messages: ReadonlyArray<TableMessage>,
  keys: ReadonlyArray<CardKey>,
): ReadonlyArray<Frame> {
  const timeline = createTimeline({ onWake: () => undefined });
  const frames: Array<Frame> = [];
  let now = 0;
  for (const message of messages) {
    timeline.receive(message, now);
    let moving = true;
    while (moving) {
      moving = timeline.advance(now);
      frames.push(
        new Map(
          keys.flatMap((key) => {
            const frame = timeline.frameFor(key);
            return frame?.visible
              ? [[key, { pose: frame.pose, jitter: frame.jitter }]]
              : [];
          }),
        ),
      );
      now += STEP_MS;
    }
  }
  return frames;
}

/** The lowest any card of `keys` stands over a card dealt before it, through every frame. */
function lowestOverEarlierCards(
  frames: ReadonlyArray<Frame>,
  keys: ReadonlyArray<CardKey>,
): number {
  let lowest = Infinity;
  for (const frame of frames) {
    const drawn = keys.flatMap((key) => frame.get(key) ?? []);
    drawn.forEach((above, index) => {
      for (const below of drawn.slice(0, index)) {
        lowest = Math.min(lowest, clearanceOver(below, above));
      }
    });
  }
  return lowest;
}

/** The cards seen part way to where they come to rest. */
function movingCards(frames: ReadonlyArray<Frame>): ReadonlySet<CardKey> {
  const last = frames.at(-1);
  return new Set(
    frames.flatMap((frame) =>
      [...frame].flatMap(([key, { pose }]) => {
        const rest = last?.get(key)?.pose;
        return rest && Math.hypot(pose.x - rest.x, pose.z - rest.z) > CARD_WIDTH
          ? [key]
          : [];
      }),
    ),
  );
}

function hittingRound(): ReadonlyArray<TableMessage> {
  const table = messageTable([SEAT], HITTING_SHOE);
  const messages = [table.snapshot(), table.bet()];
  for (let hit = 0; hit < HITS; hit++) {
    messages.push(table.act({ type: "hit" }));
  }
  return messages;
}

/** The dealer's cards in each frame where the upcard moves to let the hole card under it. */
function upcardLift(
  frames: ReadonlyArray<Frame>,
): ReadonlyArray<{ readonly upcard: DrawnCard; readonly hole: DrawnCard }> {
  const dealers = frames.flatMap((frame) => {
    const upcard = frame.get("dealer:0");
    const hole = frame.get("dealer:1");
    return upcard && hole ? [{ upcard, hole }] : [];
  });
  return dealers.filter(({ upcard }, index) => {
    const before = dealers[index - 1]?.upcard.pose;
    return before !== undefined && before.roll !== upcard.pose.roll;
  });
}

describe("a dealt card", () => {
  const frames = playedFrames(hittingRound(), [...HAND_CARDS, ...DEALER_CARDS]);

  it("is seen moving, so the checks below hold its whole way", () => {
    expect([...movingCards(frames)].toSorted()).toEqual(
      [...HAND_CARDS, ...DEALER_CARDS].toSorted(),
    );
  });

  it("never passes through the cards in its hand", () => {
    expect(lowestOverEarlierCards(frames, HAND_CARDS)).toBeGreaterThanOrEqual(
      -TOUCHING,
    );
  });

  it("never passes the hole card through the upcard", () => {
    const clearances = frames.flatMap((frame) => {
      const upcard = frame.get("dealer:0");
      const hole = frame.get("dealer:1");
      return upcard && hole ? [clearanceBetween(upcard, hole)] : [];
    });

    expect(Math.min(...clearances)).toBeGreaterThanOrEqual(-TOUCHING);
  });

  it("leaves the upcard lying until the hole card is down on the felt", () => {
    const start = upcardLift(frames)[0];

    expect(start?.hole.pose.y).toBeCloseTo(FACE_DOWN_REST_Y);
  });

  it("has the upcard up only as the hole card gets to it", () => {
    const end = upcardLift(frames).at(-1);

    const apart = (end?.hole.pose.x ?? Infinity) - (end?.upcard.pose.x ?? 0);
    expect(apart).toBeLessThan(1.5 * CARD_WIDTH);
  });
});
