import { describe, expect, it } from "vitest";
import { Vector3 } from "three";

import type { Hand } from "@aceface/engine/blackjack";

import { TABLE } from "@/lib/table";
import { cardBow } from "@/scene/blackjack/cardBow";
import { bowOffset } from "@/scene/blackjack/layout";
import { JITTER_OFFSET, JITTER_YAW } from "@/scene/blackjack/pose";
import type { Jitter, Pose } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import {
  clearanceOver,
  messageTable,
} from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { InstanceFrame } from "@/scene/blackjack/timeline/timeline";
import {
  AZIMUTH_LIMIT,
  cameraPosition,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
} from "@/scene/common/cameras/orbit";
import {
  BACK_LAYER,
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";

const SEAT = 3;
// Seat 3 is dealt 10-9 against a king up, with a 7 or an ace in the hole.
const NO_BLACKJACK_SHOE: Hand = ["ST", "HK", "D9", "C7"];
const BLACKJACK_SHOE: Hand = ["ST", "HK", "D9", "SA"];
const STEP_MS = 10;
/** The far edge has to rise this share of the card's length to be seen. */
const VISIBLE_RISE = CARD_LENGTH / 8;
const SHARES = Array.from({ length: 9 }, (_, step) => step / 8);
const SIDES = [-1, 1] as const;
const JITTERS: ReadonlyArray<Jitter> = SIDES.flatMap((x) =>
  SIDES.flatMap((z) =>
    SIDES.map((yaw) => ({
      x: x * JITTER_OFFSET,
      z: z * JITTER_OFFSET,
      yaw: yaw * JITTER_YAW,
    })),
  ),
);

type PeekFrame = {
  readonly hole: InstanceFrame;
  readonly upcard: InstanceFrame;
};

/** The dealer's cards from the deal's landing until the peek's, STEP_MS apart. */
function peekFrames(shoe: Hand): ReadonlyArray<PeekFrame> {
  const table = messageTable([SEAT], shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  timeline.receive(table.snapshot(), 0);
  const deal = table.bet();
  const peeked =
    deal.kind === "update"
      ? deal.events.find(({ type }) => type === "dealerPeeked")
      : undefined;
  if (peeked === undefined) {
    throw new Error("The dealer didn't peek");
  }
  timeline.receive(deal, 0);
  const frames: Array<PeekFrame> = [];
  for (let now = 0; timeline.displayedSeq() < peeked.seq; now += STEP_MS) {
    timeline.advance(now);
    const hole = timeline.frameFor("dealer:1");
    const upcard = timeline.frameFor("dealer:0");
    if (timeline.displayedSeq() >= peeked.seq - 1 && hole && upcard) {
      frames.push({ hole, upcard });
    }
  }
  return frames;
}

function edgeHeight(pose: Pose, side: "near" | "far"): number {
  const z = ((side === "near" ? 1 : -1) * CARD_LENGTH) / 2;
  return new Vector3(0, 0, z).applyMatrix4(
    poseMatrix(pose, { x: 0, z: 0, yaw: 0 }),
  ).y;
}

/** The lowest any point of the card's underside comes, at any jitter. */
function lowestPoint(pose: Pose): number {
  const bow = cardBow(pose);
  return Math.min(
    ...JITTERS.flatMap((jitter) => {
      const matrix = poseMatrix(pose, jitter);
      return SHARES.flatMap((across) =>
        SIDES.map((end) => {
          const x = (across - 0.5) * CARD_WIDTH;
          return new Vector3(
            x,
            bow * bowOffset("H2", x) + CARD_THICKNESS / 2,
            (end * CARD_LENGTH) / 2,
          ).applyMatrix4(matrix).y;
        }),
      );
    }),
  );
}

/** Every corner of the camera's limits, and views between them. */
const CAMERAS: ReadonlyArray<Vector3> = SHARES.flatMap((out) =>
  SHARES.flatMap((down) =>
    SHARES.map((round) =>
      cameraPosition(
        MIN_DISTANCE + (MAX_DISTANCE - MIN_DISTANCE) * out,
        MIN_POLAR + (MAX_POLAR - MIN_POLAR) * down,
        AZIMUTH_LIMIT * (2 * round - 1),
      ),
    ),
  ),
);

/** Whether a camera stands on the underside of a face-down card's plane. */
function isUndersideSeen(pose: Pose, camera: Vector3): boolean {
  return JITTERS.some(
    (jitter) =>
      camera.clone().applyMatrix4(poseMatrix(pose, jitter).invert()).y > 0,
  );
}

describe("the dealer's peek", () => {
  const frames = peekFrames(NO_BLACKJACK_SHOE);
  const poses = frames.map(({ hole }) => hole.pose);
  const resting = poses[0];
  if (resting === undefined) {
    throw new Error("The peek showed no frames");
  }

  it("tips the hole card's far edge up", () => {
    const rises = poses.map(
      (pose) => edgeHeight(pose, "far") - edgeHeight(resting, "far"),
    );

    expect(Math.max(...rises)).toBeGreaterThan(VISIBLE_RISE);
  });

  it("keeps the hole card's near edge down", () => {
    const rises = poses.map(
      (pose) => edgeHeight(pose, "near") - edgeHeight(resting, "near"),
    );

    expect(Math.max(...rises)).toBeLessThan(VISIBLE_RISE / 5);
  });

  it("looks the same with a blackjack as without", () => {
    expect(peekFrames(BLACKJACK_SHOE)).toEqual(frames);
  });

  it("shows the back on both sides of the hole card", () => {
    expect(new Set(frames.map(({ hole }) => hole.layer))).toEqual(
      new Set([BACK_LAYER]),
    );
  });

  it("puts the hole card back exactly where it was", () => {
    expect(poses.at(-1)).toEqual(resting);
  });

  it("keeps the hole card out of the felt", () => {
    expect(Math.min(...poses.map(lowestPoint))).toBeGreaterThan(TABLE.feltY);
  });

  it("keeps the hole card out of the upcard", () => {
    const clearances = frames.flatMap(({ hole, upcard }) =>
      JITTERS.flatMap((above) =>
        JITTERS.map((below) =>
          clearanceOver(
            { pose: upcard.pose, jitter: below },
            { pose: hole.pose, jitter: above },
          ),
        ),
      ),
    );

    expect(Math.min(...clearances)).toBeGreaterThan(0);
  });

  it("never turns the hole card's underside to a camera", () => {
    const seen = CAMERAS.filter((camera) =>
      poses.some((pose) => isUndersideSeen(pose, camera)),
    );

    expect(seen).toEqual([]);
  });

  it("moves nothing in instant mode", () => {
    const table = messageTable([SEAT], NO_BLACKJACK_SHOE);
    const timeline = createTimeline({ onWake: () => undefined });
    timeline.receive(table.snapshot(), 0);
    timeline.setInstant("reducedMotion", true, 0);

    timeline.receive(table.bet(), 0);

    expect([timeline.advance(0), timeline.frameFor("dealer:1")?.pose]).toEqual([
      false,
      resting,
    ]);
  });
});
