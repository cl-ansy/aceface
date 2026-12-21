import { describe, expect, it } from "vitest";
import { Vector3 } from "three";

import type { Hand } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { cardBow } from "@/scene/blackjack/cardBow";
import { bowOffset } from "@/scene/blackjack/layout";
import type { CardKey } from "@/scene/blackjack/layout";
import type { Jitter, Pose } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import {
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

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
/** Across a card and along it, as shares of its half width and half length. */
const GRID = Array.from({ length: 9 }, (_, step) => step / 4 - 1);
const SIDES = [-1, 1] as const;
// Rounding in the matrices: a thousandth of a millimetre.
const TOUCHING = 1e-5;

type Drawn = { readonly pose: Pose; readonly jitter: Jitter };

/**
 * How far a card's lowest point over another card's outline stands over
 * that card's upper surface, each as bowed as its pose bows it: below zero
 * where it passes into or under it, Infinity where it's nowhere over it.
 */
function clearanceOver(below: Drawn, above: Drawn): number {
  const intoBelow = poseMatrix(below.pose, below.jitter).invert();
  const aboveFrame = poseMatrix(above.pose, above.jitter);
  const belowBow = cardBow(below.pose);
  const aboveBow = cardBow(above.pose);
  // The side of the card under it that faces up, in its own frame.
  const up = Math.sign(Math.cos(below.pose.roll));
  const clearances = GRID.flatMap((across) =>
    GRID.flatMap((along) =>
      SIDES.map((side) => {
        const x = (across * CARD_WIDTH) / 2;
        const point = new Vector3(
          x,
          aboveBow * bowOffset("H2", x) + (side * CARD_THICKNESS) / 2,
          (along * CARD_LENGTH) / 2,
        )
          .applyMatrix4(aboveFrame)
          .applyMatrix4(intoBelow);
        const over =
          Math.abs(point.x) <= CARD_WIDTH / 2 &&
          Math.abs(point.z) <= CARD_LENGTH / 2;
        return over
          ? up * (point.y - belowBow * bowOffset("H2", point.x)) -
              CARD_THICKNESS / 2
          : Infinity;
      }),
    ),
  );
  return Math.min(...clearances);
}

type Frame = ReadonlyMap<CardKey, Drawn>;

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
    expect(lowestOverEarlierCards(frames, DEALER_CARDS)).toBeGreaterThanOrEqual(
      -TOUCHING,
    );
  });
});
