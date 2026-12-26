import CameraControls from "camera-controls";

import {
  ORBIT_MOUSE_BUTTONS,
  ORBIT_TOUCHES,
} from "@/scene/common/controls/orbitInputs";

const { ACTION } = CameraControls;

/** Two fingers still zoom while one aims. */
const AIMING_TOUCHES = { ...ORBIT_TOUCHES, one: ACTION.NONE };
const AIMING_MOUSE_BUTTONS = {
  ...ORBIT_MOUSE_BUTTONS,
  left: ACTION.NONE,
  right: ACTION.NONE,
};

/** Keeps a press that aims from turning the table, until it's let go. */
export function holdInputs(controls: CameraControls, isHeld: boolean): void {
  controls.touches = isHeld ? AIMING_TOUCHES : ORBIT_TOUCHES;
  controls.mouseButtons = isHeld ? AIMING_MOUSE_BUTTONS : ORBIT_MOUSE_BUTTONS;
}
