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
import { afterEach, beforeEach, vi } from "vitest";

import type { OrbitPose } from "@/scene/common/cameras/orbit";
import { viewOf, viewPose } from "@/scene/roulette/camera/views";

const FRAME_SECONDS = 1 / 60;
export const PARTWAY_FRAMES = 6;
export const LANDED_FRAMES = 600;
/** Desktop windows, then phones on their side and upright. */
export const SCREENS = [
  { width: 1720, height: 1281 },
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 844, height: 390 },
  { width: 667, height: 375 },
  { width: 932, height: 430 },
  { width: 430, height: 932 },
  { width: 390, height: 844 },
  { width: 390, height: 640 },
  { width: 390, height: 639 },
  { width: 390, height: 600 },
  { width: 375, height: 667 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
];
export const SCREEN = { width: 390, height: 844 };
export const LAYOUT = viewPose(viewOf(false, SCREEN));
const WHEEL = viewPose(viewOf(true, SCREEN));
export const clock = { getDelta: () => FRAME_SECONDS };

/** camera-controls makes a DOMRect as it starts, and Node has none. */
export function installCameraControls(): void {
  beforeEach(() => {
    vi.stubGlobal(
      "DOMRect",
      class {
        constructor(
          public left = 0,
          public top = 0,
          public width = 0,
          public height = 0,
        ) {}
      },
    );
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
}

/** The camera on the wheel, some frames into its way back to the layout. */
export function returning(frames: number) {
  const camera = new PerspectiveCamera();
  const controls = new CameraControls(camera);
  const play = (count: number) => {
    for (let frame = 0; frame < count; frame += 1) {
      controls.update(FRAME_SECONDS);
    }
  };
  const look = ({ position, target }: OrbitPose, isEasing: boolean) =>
    controls.setLookAt(...position.toArray(), ...target.toArray(), isEasing);
  void look(WHEEL, false);
  play(1);
  void look(LAYOUT, true);
  play(frames);
  return { camera, controls, play };
}
