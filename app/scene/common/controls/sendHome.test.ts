import CameraControls from "camera-controls";
import {
  Box3,
  Matrix4,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Sphere,
  Spherical,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { afterEach, expect, it, vi } from "vitest";

import {
  DEFAULT_AZIMUTH,
  orbitPose,
  START_DISTANCE,
} from "@/scene/common/cameras/orbit";
import { sendHome } from "@/scene/common/controls/sendHome";

const IDLE_MS = 500;
const FRAME_MS = 16;
const SWING = 0.64;
const SMALL_SHARE = 0.05;

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Seconds since the last read, as three's clock counts them, over a time the test passes. */
function fakeClock() {
  let nowMs = 0;
  let readMs = 0;
  return {
    pass: (ms: number) => {
      nowMs += ms;
    },
    getDelta: () => {
      const delta = (nowMs - readMs) / 1000;
      readMs = nowMs;
      return delta;
    },
  };
}

function poseAt(azimuth: number) {
  return orbitPose(azimuth, START_DISTANCE.large);
}

it("starts a swing gently after the table sat idle", () => {
  // camera-controls makes one as it starts, and Node has none.
  vi.stubGlobal("DOMRect", class {});
  CameraControls.install({
    THREE: {
      Box3,
      Matrix4,
      Quaternion,
      Raycaster,
      Sphere,
      Spherical,
      Vector2,
      Vector3,
      Vector4,
    },
  });
  const controls = new CameraControls(new PerspectiveCamera());
  const clock = fakeClock();
  sendHome(controls, clock, poseAt(DEFAULT_AZIMUTH), false);
  controls.update(clock.getDelta());
  const start = controls.azimuthAngle;
  clock.pass(IDLE_MS);

  sendHome(controls, clock, poseAt(DEFAULT_AZIMUTH + SWING), true);
  clock.pass(FRAME_MS);
  controls.update(clock.getDelta());

  const covered = controls.azimuthAngle - start;
  expect(covered).toBeGreaterThan(0);
  expect(covered).toBeLessThan(SWING * SMALL_SHARE);
});
