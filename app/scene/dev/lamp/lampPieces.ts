import type { CardName } from "@aceface/engine";
import { HIDDEN_CARD } from "@aceface/engine/blackjack";
import { MathUtils } from "three";

import type { ChipDenomination } from "@/lib/chips";
import { boxPlacement, TABLE } from "@/lib/table";
import type { Placement, TablePoint } from "@/lib/table";
import {
  CARD_REST_Y,
  cardRests,
  FACE_DOWN_REST_Y,
  FLAT_REST,
} from "@/scene/blackjack/pieces/cardRests";
import { CHIP_REST_Y } from "@/scene/blackjack/pieces/layout";
import { cardLayerIndex } from "@/scene/common/meshes/cards";
import {
  chipLayerIndex,
  CHIP_THICKNESS,
} from "@/scene/common/meshes/chipModel";
import {
  FACE_DOWN_ROLL,
  FACE_UP_ROLL,
  LEVEL_PITCH,
  NO_JITTER,
} from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import type { InstanceFrame } from "@/scene/common/timeline/instancePool";

type Hand = {
  readonly box: TablePoint;
  readonly cards: ReadonlyArray<CardName>;
  /** Bottom to top. */
  readonly bet: ReadonlyArray<ChipDenomination>;
};

/** As `deal()` lays them in aceface-assets' `experiments/lobby.py`, for its renders. */
const HANDS: ReadonlyArray<Hand> = [
  {
    box: { x: -0.01, z: 2.06 },
    cards: ["HA", "SK"],
    bet: [100, 100, 100, 25, 25],
  },
  { box: { x: 3.71, z: 0.82 }, cards: ["DT", "C6"], bet: [500, 500] },
  { box: { x: -3.79, z: 0.81 }, cards: ["S9", "H9"], bet: [5, 5, 5, 5, 5, 5] },
];
const CARD_FAN = { across: 0.26, up: 0.24 };
const BET_SPOT = { across: 1.05, out: 0.25 };
const STACK_WOBBLE = 0.006;
const STACK_TURN = 1.3;

const UPCARD: CardName = "D7";
const DEALER_CARD_X = 0.45;

function frame(piece: string, layer: number, pose: Pose): InstanceFrame {
  return { piece, slot: 0, pose, layer, jitter: NO_JITTER, visible: true };
}

/** A point `across` and `out` from a placement, in its own axes. */
function beside(
  { x, z, rotationY }: Placement,
  across: number,
  out: number,
): TablePoint {
  const sin = Math.sin(rotationY);
  const cos = Math.cos(rotationY);
  return { x: x + across * cos + out * sin, z: z - across * sin + out * cos };
}

function handCards({ box, cards }: Hand): ReadonlyArray<InstanceFrame> {
  const placement = boxPlacement(box);
  const rests = cardRests(cards, CARD_FAN.across);
  return cards.map((card, index) => {
    const { rise, tilt } = rests[index] ?? FLAT_REST;
    const across = CARD_FAN.across * (index - 0.5);
    return frame("card", cardLayerIndex(card), {
      ...beside(placement, across, -CARD_FAN.up * index),
      y: CARD_REST_Y + rise,
      yaw: placement.rotationY,
      roll: FACE_UP_ROLL + tilt,
      pitch: LEVEL_PITCH,
    });
  });
}

function betChips({ box, bet }: Hand): ReadonlyArray<InstanceFrame> {
  const { x, z } = beside(boxPlacement(box), BET_SPOT.across, BET_SPOT.out);
  return bet.map((denomination, index) =>
    frame("chip", chipLayerIndex(denomination), {
      x: x + STACK_WOBBLE * Math.sin(index * 5),
      y: CHIP_REST_Y + index * CHIP_THICKNESS,
      z: z + STACK_WOBBLE * Math.cos(index * 3),
      yaw: index * STACK_TURN,
      roll: FACE_UP_ROLL,
      pitch: LEVEL_PITCH,
    }),
  );
}

function dealerCards(): ReadonlyArray<InstanceFrame> {
  const level = { z: TABLE.dealerRow.z, yaw: 0, pitch: LEVEL_PITCH };
  return [
    frame("card", cardLayerIndex(UPCARD), {
      ...level,
      x: -DEALER_CARD_X,
      y: CARD_REST_Y,
      roll: FACE_UP_ROLL,
    }),
    frame("card", cardLayerIndex(HIDDEN_CARD), {
      ...level,
      x: DEALER_CARD_X,
      y: FACE_DOWN_REST_Y,
      roll: FACE_DOWN_ROLL,
    }),
  ];
}

export type LampPieces = {
  readonly cards: ReadonlyArray<InstanceFrame>;
  readonly chips: ReadonlyArray<InstanceFrame>;
};

function inSlots(
  frames: ReadonlyArray<InstanceFrame>,
): ReadonlyArray<InstanceFrame> {
  return frames.map((each, slot) => ({ ...each, slot }));
}

/** The hands, the bets and the dealer's cards of the renders. */
export const DEALT: LampPieces = {
  cards: inSlots([...HANDS.flatMap(handCards), ...dealerCards()]),
  chips: inSlots(HANDS.flatMap(betChips)),
};

/** The open felt between the boxes and the rail, from the rail's centre. */
const SLIDE_RADIUS = 7.68;
const SLIDE_REACH = 0.75;
const SLIDE_SECONDS = 3;
const REST_SECONDS = 1;
const LEG_SECONDS = SLIDE_SECONDS + REST_SECONDS;

/** What slides, each the same angle behind the one in front, and how far off the felt it gets on the way. */
const CARD_LIFT = 0.5;
const CARD_CLEARANCE = 0.13;
const CHIP_GAP = 0.06;
const SLIDING_CHIPS: ReadonlyArray<{
  readonly denomination: ChipDenomination;
  readonly lift: number;
}> = [
  { denomination: 1, lift: 0 },
  { denomination: 25, lift: 0.35 },
  { denomination: 100, lift: 0.9 },
];

/** How far across the pieces are, from 0 to 1: over, a rest, back and a rest. */
function slideShare(seconds: number): number {
  const leg = seconds % (2 * LEG_SECONDS);
  const share = Math.min((leg % LEG_SECONDS) / SLIDE_SECONDS, 1);
  const eased = share * share * (3 - 2 * share);
  return leg < LEG_SECONDS ? eased : 1 - eased;
}

function onSlide(angle: number, y: number, yaw: number): Pose {
  return {
    x: TABLE.railCentre.x + SLIDE_RADIUS * Math.sin(angle),
    y,
    z: TABLE.railCentre.z + SLIDE_RADIUS * Math.cos(angle),
    yaw,
    roll: FACE_UP_ROLL,
    pitch: LEVEL_PITCH,
  };
}

/** A card and three chips that go back and forth over the felt, resting on it at each end. */
export function slidingPieces(seconds: number): LampPieces {
  const share = slideShare(seconds);
  const angle = MathUtils.lerp(-SLIDE_REACH, SLIDE_REACH, share);
  const rise = Math.sin(Math.PI * share);
  return {
    cards: [
      frame(
        "card",
        cardLayerIndex("SA"),
        onSlide(angle, CARD_REST_Y + CARD_LIFT * rise, angle + Math.PI / 2),
      ),
    ],
    chips: SLIDING_CHIPS.map(({ denomination, lift }, index) =>
      frame(
        "chip",
        chipLayerIndex(denomination),
        onSlide(
          angle - CARD_CLEARANCE - CHIP_GAP * index,
          CHIP_REST_Y + lift * rise,
          angle,
        ),
      ),
    ),
  };
}

/** Everything on the felt, each piece in a slot of its own. */
export function withSliding(sliding: LampPieces): LampPieces {
  return {
    cards: inSlots([...DEALT.cards, ...sliding.cards]),
    chips: inSlots([...DEALT.chips, ...sliding.chips]),
  };
}
