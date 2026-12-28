import { PerspectiveCamera } from "three";

import {
  cameraPosition,
  orbitPose,
  START_POLAR,
} from "@/scene/common/cameras/orbit";

/** The start view as camera-controls builds it: turned to the target from the pose, then moved by the focal offset. */
export function startView(
  azimuth: number,
  distance: number,
  size: { readonly width: number; readonly height: number },
): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, size.width / size.height, 0.5, 100);
  const { position, target } = orbitPose(azimuth, distance);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.position.copy(cameraPosition(distance, START_POLAR, azimuth));
  camera.updateMatrixWorld();
  return camera;
}
