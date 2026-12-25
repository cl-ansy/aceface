import type { RootState } from "@react-three/fiber";
import type CameraControls from "camera-controls";

import type { OrbitPose } from "@/scene/common/cameras/orbit";

/**
 * Sends the camera to a view, landing at once or easing there. The next
 * frame moves it by the time since the clock was last read, which on the
 * demand frameloop is however long the table sat idle, so a move that eases
 * reads the clock first.
 */
export function sendHome(
  controls: CameraControls,
  clock: Pick<RootState["clock"], "getDelta">,
  { position, target }: OrbitPose,
  transition: boolean,
): void {
  if (transition) {
    clock.getDelta();
  }
  void controls.setLookAt(
    position.x,
    position.y,
    position.z,
    target.x,
    target.y,
    target.z,
    transition,
  );
}
