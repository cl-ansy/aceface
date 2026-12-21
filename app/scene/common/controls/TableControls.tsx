import { useEffect, useRef } from "react";
import type { ComponentProps } from "react";
import type { Camera } from "three";
import { invalidate, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import CameraControlsPrimitive from "camera-controls";

import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { LARGE_VIEWPORT_QUERY } from "@/lib/viewport";
import {
  AZIMUTH_LIMIT,
  DEFAULT_AZIMUTH,
  FOCAL_OFFSET_Y,
  homeMove,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  orbitPose,
  START_DISTANCE,
} from "@/scene/common/cameras/orbit";

const { ACTION } = CameraControlsPrimitive;
// No truck: it would slide the target off the rail centre, and every later
// drag would orbit somewhere off the rail's curve.
const MOUSE_BUTTONS = {
  left: ACTION.ROTATE,
  right: ACTION.ROTATE,
  wheel: ACTION.DOLLY,
  middle: ACTION.DOLLY,
};
const TOUCHES = {
  one: ACTION.TOUCH_ROTATE,
  two: ACTION.TOUCH_DOLLY,
  three: ACTION.NONE,
};

type Placed = {
  readonly camera: Camera;
  readonly azimuth: number | undefined;
};

/**
 * Orbits the rail centre, so a drag swings the camera along the rail facing
 * the dealer. `homeAzimuth` is the view to start from, undefined until it's
 * known, and the camera moves there again only when it changes.
 */
export default function TableControls({
  homeAzimuth,
  ...props
}: ComponentProps<typeof CameraControls> & {
  readonly homeAzimuth?: number;
}) {
  const ref = useRef<CameraControlsPrimitive>(null);
  const placed = useRef<Placed | null>(null);
  const camera = useThree((state) => state.camera);

  // drei builds new controls when TableCamera becomes the default camera,
  // after this component's first effects have run, so a new camera lands on
  // its view at once. setLookAt fires no event, so nothing else would ask
  // the demand frameloop for a frame.
  useEffect(() => {
    const controls = ref.current;
    if (controls === null) {
      return;
    }
    const previous = placed.current;
    const isNewCamera = previous?.camera !== camera;
    if (isNewCamera) {
      void controls.setFocalOffset(0, FOCAL_OFFSET_Y, 0, false);
    }
    const move = isNewCamera
      ? { transition: false }
      : homeMove(
          previous.azimuth,
          homeAzimuth,
          window.matchMedia(REDUCED_MOTION_QUERY).matches,
        );
    placed.current = { camera, azimuth: homeAzimuth };
    if (move === null) {
      return;
    }
    const isLargeViewport = window.matchMedia(LARGE_VIEWPORT_QUERY).matches;
    const { position, target } = orbitPose(
      homeAzimuth ?? DEFAULT_AZIMUTH,
      isLargeViewport ? START_DISTANCE.large : START_DISTANCE.small,
    );
    void controls.setLookAt(
      position.x,
      position.y,
      position.z,
      target.x,
      target.y,
      target.z,
      move.transition,
    );
    invalidate();
  }, [camera, homeAzimuth]);

  return (
    <CameraControls
      ref={ref}
      minDistance={MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      minPolarAngle={MIN_POLAR}
      maxPolarAngle={MAX_POLAR}
      minAzimuthAngle={-AZIMUTH_LIMIT}
      maxAzimuthAngle={AZIMUTH_LIMIT}
      mouseButtons={MOUSE_BUTTONS}
      touches={TOUCHES}
      {...props}
    />
  );
}
