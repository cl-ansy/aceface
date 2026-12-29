import CameraControls from "camera-controls";

const { ACTION } = CameraControls;

// No truck: it would slide the target off what the camera orbits, and every
// later drag would orbit somewhere else.
export const ORBIT_MOUSE_BUTTONS = {
  left: ACTION.ROTATE,
  right: ACTION.ROTATE,
  wheel: ACTION.DOLLY,
  middle: ACTION.DOLLY,
};
export const ORBIT_TOUCHES = {
  one: ACTION.TOUCH_ROTATE,
  two: ACTION.TOUCH_DOLLY,
  three: ACTION.NONE,
};

/** camera-controls zooms on a trackpad's pinch, whatever the wheel does, and any further out shows past the lobby's walls. */
export const MIN_ZOOM = 1;
