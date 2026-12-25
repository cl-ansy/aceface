import { describe, expect, it } from "vitest";
import { Matrix3, Vector3 } from "three";

import type { Pose } from "@/scene/blackjack/pieces/pose";
import {
  FACE_DOWN_ROLL,
  FACE_UP_ROLL,
  LEVEL_PITCH,
} from "@/scene/blackjack/pieces/pose";
import { NO_JITTER } from "@/scene/blackjack/pieces/pose";
import { poseMatrix } from "@/scene/blackjack/pieces/poseMatrix";

const UP = new Vector3(0, 1, 0);
const TIP = 0.08;

function pose(roll: number): Pose {
  return { x: 1, y: 2, z: 3, yaw: 0.7, roll, pitch: LEVEL_PITCH };
}

function faceNormal(roll: number): Vector3 {
  const normalMatrix = new Matrix3().getNormalMatrix(
    poseMatrix(pose(roll), NO_JITTER),
  );
  return UP.clone().applyMatrix3(normalMatrix).normalize();
}

describe("poseMatrix", () => {
  it("turns a face-up card's face toward +y", () => {
    expect(faceNormal(FACE_UP_ROLL).y).toBeCloseTo(1);
  });

  it("turns a face-down card's face toward -y", () => {
    expect(faceNormal(FACE_DOWN_ROLL).y).toBeCloseTo(-1);
  });

  it("places the card at its pose plus its jitter", () => {
    const matrix = poseMatrix(pose(FACE_UP_ROLL), {
      x: 0.01,
      z: -0.02,
      yaw: 0,
    });

    const position = new Vector3().setFromMatrixPosition(matrix);

    expect(position.toArray()).toEqual([1.01, 2, 2.98]);
  });

  it("tips a piece about the table's x axis by its pitch", () => {
    const tipped = { ...pose(FACE_UP_ROLL), yaw: 0, pitch: TIP };

    const normal = UP.clone()
      .applyMatrix3(
        new Matrix3().getNormalMatrix(poseMatrix(tipped, NO_JITTER)),
      )
      .normalize();

    expect([normal.x, normal.y, normal.z]).toEqual([
      0,
      expect.closeTo(Math.cos(TIP)),
      expect.closeTo(Math.sin(TIP)),
    ]);
  });
});
