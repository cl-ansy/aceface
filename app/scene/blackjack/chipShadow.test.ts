import { describe, expect, it } from "vitest";
import { Matrix4, Vector3 } from "three";

import { TABLE } from "@/lib/table";
import {
  chipShadowMatrix,
  chipShadowStrength,
} from "@/scene/blackjack/chipShadow";
import { CHIP_THICKNESS } from "@/scene/blackjack/chips";
import { CHIP_REST_Y, rackFloat, stackPose } from "@/scene/blackjack/layout";
import { FACE_UP_ROLL, LEVEL_PITCH } from "@/scene/blackjack/pose";
import type { Pose } from "@/scene/blackjack/pose";

const RESTING: Pose = {
  x: 1,
  y: CHIP_REST_Y,
  z: 2,
  yaw: 0.3,
  roll: FACE_UP_ROLL,
  pitch: LEVEL_PITCH,
};
const JITTER = { x: 0.01, z: -0.02, yaw: 0.03 };

function shadowCentre(pose: Pose): Vector3 {
  return new Vector3().setFromMatrixPosition(
    chipShadowMatrix(pose, JITTER, new Matrix4(), new Matrix4()),
  );
}

describe("chipShadowStrength", () => {
  it("is full under a chip on the felt", () => {
    expect(chipShadowStrength(RESTING)).toBe(1);
  });

  it("fades as the chip lifts", () => {
    expect(
      chipShadowStrength({ ...RESTING, y: CHIP_REST_Y + CHIP_THICKNESS / 2 }),
    ).toBeCloseTo(0.5);
  });

  it("is none for the second chip of a stack", () => {
    expect(chipShadowStrength(stackPose(RESTING, 1))).toBeCloseTo(0);
  });

  it("is none for a chip under the felt", () => {
    expect(
      chipShadowStrength({ ...RESTING, y: TABLE.feltY - CHIP_THICKNESS }),
    ).toBe(0);
  });

  it("is none for the rack's chips", () => {
    const strengths = rackFloat().map(({ pose }) => chipShadowStrength(pose));

    expect(new Set(strengths)).toEqual(new Set([0]));
  });
});

describe("chipShadowMatrix", () => {
  it("lays the shadow under the chip, jitter included", () => {
    const centre = shadowCentre(RESTING);

    expect([centre.x, centre.z]).toEqual([
      RESTING.x + JITTER.x,
      RESTING.z + JITTER.z,
    ]);
  });

  it("keeps the shadow on the felt as the chip lifts", () => {
    expect(shadowCentre({ ...RESTING, y: CHIP_REST_Y + 1 }).y).toBe(
      shadowCentre(RESTING).y,
    );
  });

  it("lays the shadow under the chip's base", () => {
    expect(shadowCentre(RESTING).y).toBeLessThan(CHIP_REST_Y);
  });
});
