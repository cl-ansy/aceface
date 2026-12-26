import { Vector3 } from "three";
import type { RootState } from "@react-three/fiber";
import type CameraControls from "camera-controls";

import type { OrbitPose } from "@/scene/common/cameras/orbit";
import { sendHome } from "@/scene/common/controls/sendHome";

function pose(controls: CameraControls, isEnd: boolean): OrbitPose {
  return {
    position: controls.getPosition(new Vector3(), isEnd),
    target: controls.getTarget(new Vector3(), isEnd),
  };
}

/** Stops the camera partway to where it's going. Gives back what sends it on, or null when it was already still. */
export function holdStill(
  controls: CameraControls,
  clock: Pick<RootState["clock"], "getDelta">,
): (() => void) | null {
  if (!controls.active) {
    return null;
  }
  const end = pose(controls, true);
  sendHome(controls, clock, pose(controls, false), false);
  return () => sendHome(controls, clock, end, true);
}
