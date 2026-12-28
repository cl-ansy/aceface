import { describe, expect, it } from "vitest";
import { Matrix3, Vector3 } from "three";

import type { Pose } from "@/scene/common/meshes/pose";
import {
  FACE_DOWN_ROLL,
  FACE_UP_ROLL,
  LEVEL_PITCH,
} from "@/scene/common/meshes/pose";
import { NO_JITTER } from "@/scene/common/meshes/pose";
import { poseMatrix } from "@/scene/common/meshes/poseMatrix";

const UP = new Vector3(0, 1, 0);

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
});
