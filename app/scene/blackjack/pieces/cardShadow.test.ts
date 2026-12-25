import { describe, expect, it } from "vitest";
import { Matrix4, Vector3 } from "three";

import { TABLE } from "@/lib/table";
import { CARD_REST_Y, cardRests } from "@/scene/blackjack/pieces/cardRests";
import {
  cardShadowMatrix,
  cardShadowStrength,
} from "@/scene/blackjack/pieces/cardShadow";
import { CARD_FAN_X } from "@/scene/blackjack/pieces/layout";
import {
  FACE_DOWN_ROLL,
  FACE_UP_ROLL,
  LEVEL_PITCH,
  NO_JITTER,
} from "@/scene/blackjack/pieces/pose";
import type { Pose } from "@/scene/blackjack/pieces/pose";
import { FELT_SHADOW_LIFT } from "@/scene/common/meshes/feltShadow";

const RESTING: Pose = {
  x: 1,
  y: CARD_REST_Y,
  z: 2,
  yaw: 0.3,
  roll: FACE_UP_ROLL,
  pitch: LEVEL_PITCH,
};
// Higher than any card stands in a hand, as a dealt card glides.
const GLIDING_RISE = 0.12;
const SEVEN_CARDS = ["H2", "S3", "D4", "C5", "H6", "S7", "D8"] as const;
// Finer than the lift, 0.0008.
const LIFT_DIGITS = 6;

function shadowCentre(pose: Pose): Vector3 {
  return new Vector3().setFromMatrixPosition(
    cardShadowMatrix(pose, NO_JITTER, new Matrix4(), new Matrix4()),
  );
}

function shadowNormal(pose: Pose): Vector3 {
  return new Vector3(0, 1, 0).transformDirection(
    cardShadowMatrix(pose, NO_JITTER, new Matrix4(), new Matrix4()),
  );
}

describe("cardShadowStrength", () => {
  it("is full under a resting card", () => {
    expect(cardShadowStrength(RESTING)).toBe(1);
  });

  it("stays full under every card of a fanned hand, its free edge on the felt", () => {
    const strengths = cardRests(SEVEN_CARDS, CARD_FAN_X).map(({ rise, tilt }) =>
      cardShadowStrength({
        ...RESTING,
        y: CARD_REST_Y + rise,
        roll: FACE_UP_ROLL + tilt,
      }),
    );

    expect(Math.min(...strengths)).toBeCloseTo(1, 2);
  });

  it("is gone under a card turning on its edge", () => {
    expect(
      cardShadowStrength({
        ...RESTING,
        roll: (FACE_UP_ROLL + FACE_DOWN_ROLL) / 2,
      }),
    ).toBe(0);
  });

  it("is gone under a gliding card", () => {
    expect(
      cardShadowStrength({ ...RESTING, y: CARD_REST_Y + GLIDING_RISE }),
    ).toBe(0);
  });
});

describe("cardShadowMatrix", () => {
  it("lays the shadow under the card", () => {
    const centre = shadowCentre(RESTING);

    expect([centre.x, centre.z]).toEqual([RESTING.x, RESTING.z]);
  });

  it("lays the shadow FELT_SHADOW_LIFT over the felt", () => {
    expect(shadowCentre(RESTING).y).toBeCloseTo(
      TABLE.feltY + FELT_SHADOW_LIFT,
      LIFT_DIGITS,
    );
  });

  it("lays a face-down card's shadow face up", () => {
    expect(shadowNormal({ ...RESTING, roll: FACE_DOWN_ROLL }).y).toBeCloseTo(1);
  });
});
