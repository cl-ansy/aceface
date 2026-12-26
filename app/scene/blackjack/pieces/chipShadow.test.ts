import { describe, expect, it } from "vitest";
import { Matrix4, Vector3 } from "three";

import { TABLE } from "@/lib/table";
import {
  chipShadowMatrix,
  chipShadowStrength,
} from "@/scene/common/meshes/chipShadow";
import { CHIP_REST_Y, stackPose } from "@/scene/blackjack/pieces/layout";
import { FACE_UP_ROLL, LEVEL_PITCH } from "@/scene/common/meshes/pose";
import type { Pose } from "@/scene/common/meshes/pose";
import { rackFloat } from "@/scene/blackjack/pieces/rack";
import { CHIP_THICKNESS } from "@/scene/common/meshes/chipModel";
import { FELT_SHADOW_LIFT } from "@/scene/common/meshes/feltShadow";

const RESTING: Pose = {
  x: 1,
  y: CHIP_REST_Y,
  z: 2,
  yaw: 0.3,
  roll: FACE_UP_ROLL,
  pitch: LEVEL_PITCH,
};
// Finer than the lift, 0.0008.
const LIFT_DIGITS = 6;
const SLIGHT_TIP = 0.05;
const ON_EDGE = Math.PI / 2;
const JITTER = { x: 0.01, z: -0.02, yaw: 0.03 };

function shadowCentre(pose: Pose): Vector3 {
  return new Vector3().setFromMatrixPosition(
    chipShadowMatrix(pose, JITTER, TABLE.feltY, new Matrix4(), new Matrix4()),
  );
}

describe("chipShadowStrength", () => {
  it("is full under a chip on the felt", () => {
    expect(chipShadowStrength(RESTING, TABLE.feltY, CHIP_REST_Y)).toBe(1);
  });

  it("fades as the chip lifts", () => {
    expect(
      chipShadowStrength(
        { ...RESTING, y: CHIP_REST_Y + CHIP_THICKNESS / 2 },
        TABLE.feltY,
        CHIP_REST_Y,
      ),
    ).toBeCloseTo(0.5);
  });

  it("is none for the second chip of a stack", () => {
    expect(
      chipShadowStrength(stackPose(RESTING, 1), TABLE.feltY, CHIP_REST_Y),
    ).toBeCloseTo(0);
  });

  it("is none for a chip under the felt", () => {
    expect(
      chipShadowStrength(
        { ...RESTING, y: TABLE.feltY - CHIP_THICKNESS },
        TABLE.feltY,
        CHIP_REST_Y,
      ),
    ).toBe(0);
  });

  it("is partial for a chip tipped a little", () => {
    const strength = chipShadowStrength(
      { ...RESTING, pitch: SLIGHT_TIP },
      TABLE.feltY,
      CHIP_REST_Y,
    );

    expect(strength).toBeGreaterThan(0.5);
    expect(strength).toBeLessThan(1);
  });

  it("is none for a chip on edge at the felt's height", () => {
    expect(
      chipShadowStrength(
        { ...RESTING, pitch: ON_EDGE },
        TABLE.feltY,
        CHIP_REST_Y,
      ),
    ).toBe(0);
  });

  it("is none for the rack's chips", () => {
    const strengths = rackFloat().map(({ pose }) =>
      chipShadowStrength(pose, TABLE.feltY, CHIP_REST_Y),
    );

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

  it("lays the shadow FELT_SHADOW_LIFT over the felt", () => {
    expect(shadowCentre(RESTING).y).toBeCloseTo(
      TABLE.feltY + FELT_SHADOW_LIFT,
      LIFT_DIGITS,
    );
  });

  it("lays a tipped chip's shadow flat", () => {
    const normal = new Vector3(0, 1, 0).transformDirection(
      chipShadowMatrix(
        { ...RESTING, pitch: SLIGHT_TIP },
        JITTER,
        TABLE.feltY,
        new Matrix4(),
        new Matrix4(),
      ),
    );

    expect(normal.y).toBeCloseTo(1, LIFT_DIGITS);
  });
});
