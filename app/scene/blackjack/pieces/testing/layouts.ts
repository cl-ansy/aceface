import type { CardName } from "@aceface/engine";
import type {
  PublicView,
  SeatNumber,
  HandView,
  RoundView,
} from "@aceface/engine/blackjack";
import { createTableRules } from "@aceface/engine/blackjack";

import { Vector3 } from "three";

import type { CardKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import { NO_JITTER } from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import { poseMatrix } from "@/scene/common/meshes/poseMatrix";
import { CARD_LENGTH, CARD_WIDTH } from "@/scene/common/meshes/cards";
import { CHIP_DIAMETER, CHIP_THICKNESS } from "@/scene/common/meshes/chipModel";

export const FIVE_CARDS: ReadonlyArray<CardName> = [
  "H2",
  "S3",
  "D4",
  "C5",
  "H6",
];

export type Rect = {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly halfWidth: number;
  readonly halfLength: number;
};

export function axes(rect: Rect): ReadonlyArray<readonly [number, number]> {
  const cos = Math.cos(rect.yaw);
  const sin = Math.sin(rect.yaw);
  return [
    [cos, -sin],
    [sin, cos],
  ];
}

export function corners(rect: Rect): ReadonlyArray<readonly [number, number]> {
  const [across, along] = axes(rect);
  if (!across || !along) {
    throw new Error("A rect has two axes");
  }
  return [-1, 1].flatMap((i) =>
    [-1, 1].map(
      (j) =>
        [
          rect.x +
            i * rect.halfWidth * across[0] +
            j * rect.halfLength * along[0],
          rect.z +
            i * rect.halfWidth * across[1] +
            j * rect.halfLength * along[1],
        ] as const,
    ),
  );
}

export function footprint({ pose }: PieceTarget): Rect {
  return {
    x: pose.x,
    z: pose.z,
    yaw: pose.yaw,
    halfWidth: CARD_WIDTH / 2,
    halfLength: CARD_LENGTH / 2,
  };
}

export function hand(
  id: number,
  seat: SeatNumber,
  cards: ReadonlyArray<CardName>,
): HandView {
  return {
    id,
    seat,
    cards,
    betCents: 1000,
    fromSplit: false,
    doubled: false,
    status: "stood",
    settlement: null,
  };
}

export function viewWith(round: Partial<RoundView>): PublicView {
  return {
    seq: 1,
    rules: createTableRules({}),
    phase: "playing",
    seats: {},
    round: {
      dealer: ["S9", "hidden"],
      holeCardRevealed: false,
      hands: [],
      insurance: [],
      departedSeats: [],
      opensAt: null,
      ...round,
    },
    lastRound: null,
    lastRoundEndedAt: null,
    shoe: { remaining: 300, cutCardReached: false },
    deadline: null,
  };
}

export function handTargets(
  layout: ReadonlyMap<CardKey, PieceTarget>,
  handId: number,
): Array<PieceTarget> {
  return [...layout].flatMap(([key, target]) =>
    key.startsWith(`hand:${handId}:`) ? [target] : [],
  );
}

const RIM_SAMPLES = 32;

/** Points round both faces' rims of a chip standing at `pose`. */
export function rimPoints(pose: Pose): ReadonlyArray<Vector3> {
  const matrix = poseMatrix(pose, NO_JITTER);
  return [0, CHIP_THICKNESS].flatMap((height) =>
    Array.from({ length: RIM_SAMPLES }, (_, index) => {
      const angle = (index / RIM_SAMPLES) * 2 * Math.PI;
      return new Vector3(
        (CHIP_DIAMETER / 2) * Math.cos(angle),
        height,
        (CHIP_DIAMETER / 2) * Math.sin(angle),
      ).applyMatrix4(matrix);
    }),
  );
}
