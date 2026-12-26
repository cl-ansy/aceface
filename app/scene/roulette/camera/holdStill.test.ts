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
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { holdStill } from "@/scene/roulette/camera/holdStill";
import { viewOf, viewPose } from "@/scene/roulette/camera/views";

const FRAME_SECONDS = 1 / 60;
const PARTWAY_FRAMES = 6;
const LANDED_FRAMES = 600;
const SCREEN = { width: 390, height: 844 };
const LAYOUT = viewPose(viewOf(false, SCREEN));
const WHEEL = viewPose(viewOf(true, SCREEN));
const clock = { getDelta: () => FRAME_SECONDS };

beforeEach(() => {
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
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The camera on the wheel, some frames into its way back to the layout. */
function returning(frames: number) {
  const camera = new PerspectiveCamera();
  const controls = new CameraControls(camera);
  const play = (count: number) => {
    for (let frame = 0; frame < count; frame += 1) {
      controls.update(FRAME_SECONDS);
    }
  };
  const look = ({ position, target }: typeof LAYOUT, isEasing: boolean) =>
    controls.setLookAt(...position.toArray(), ...target.toArray(), isEasing);
  void look(WHEEL, false);
  play(1);
  void look(LAYOUT, true);
  play(frames);
  return { camera, controls, play };
}

it("stops the camera where it is", () => {
  const { camera, controls, play } = returning(PARTWAY_FRAMES);
  const stoppedAt = camera.position.clone();

  holdStill(controls, clock);
  play(PARTWAY_FRAMES);

  expect(camera.position.distanceTo(stoppedAt)).toBeCloseTo(0);
});

it("sends the camera on to where it was going", () => {
  const { camera, controls, play } = returning(PARTWAY_FRAMES);

  holdStill(controls, clock)?.();
  play(LANDED_FRAMES);

  expect(camera.position.distanceTo(LAYOUT.position)).toBeCloseTo(0, 1);
});

it("leaves a camera that isn't moving alone", () => {
  const { controls } = returning(LANDED_FRAMES);

  expect(holdStill(controls, clock)).toBeNull();
});
