import { describe, expect, it } from "vitest";
import { Matrix3, Vector3 } from "three";

import type { Pose } from "@/scene/blackjack/pose";
import { FACE_DOWN_ROLL, FACE_UP_ROLL } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import type { Jitter } from "@/scene/blackjack/timeline/timeline";

const NO_JITTER: Jitter = { x: 0, z: 0, yaw: 0 };
const UP = new Vector3(0, 1, 0);

function pose(roll: number): Pose {
  return { x: 1, y: 2, z: 3, yaw: 0.7, roll };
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
});
