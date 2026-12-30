import { useLayoutEffect, useRef } from "react";
import type { ComponentProps } from "react";
import type { Camera } from "three";
import { invalidate, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import type CameraControlsPrimitive from "camera-controls";
import { useAtomValue } from "jotai";

import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { LARGE_VIEWPORT_QUERY } from "@/lib/viewport";
import {
  AZIMUTH_LIMIT,
  DEFAULT_HOME,
  FOCAL_OFFSET_Y,
  homeMove,
  MAX_DISTANCE,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  orbitPose,
  START_DISTANCE,
} from "@/scene/common/cameras/orbit";
import type { CameraHome } from "@/scene/common/cameras/orbit";
import {
  MIN_ZOOM,
  ORBIT_MOUSE_BUTTONS,
  ORBIT_TOUCHES,
} from "@/scene/common/controls/orbitInputs";
import { sendHome } from "@/scene/common/controls/sendHome";
import { landingAtom } from "@/state/lobbyScene";

type Placed = {
  readonly camera: Camera;
  readonly home: CameraHome | undefined;
};

/**
 * Orbits the rail centre, so a drag swings the camera along the rail facing
 * the dealer. `home` is the view to start from, undefined until it's
 * known, and the camera moves there again only when it changes. A camera that
 * glided here is at the default view, and eases to that one.
 */
export default function TableControls({
  home,
  ...props
}: ComponentProps<typeof CameraControls> & {
  readonly home?: CameraHome;
}) {
  const ref = useRef<CameraControlsPrimitive>(null);
  const placed = useRef<Placed | null>(null);
  const camera = useThree((state) => state.camera);
  const clock = useThree((state) => state.clock);
  const hasGlided = useAtomValue(landingAtom)?.hasGlided === true;

  // drei builds new controls when TableCamera becomes the default camera,
  // after this component's first effects have run, so a new camera lands on
  // its view at once. It does so before the next frame, or the controls would
  // turn it to where they start. setLookAt fires no event, so nothing else
  // would ask the demand frameloop for a frame.
  useLayoutEffect(() => {
    const controls = ref.current;
    if (controls === null) {
      return;
    }
    const isLargeViewport = window.matchMedia(LARGE_VIEWPORT_QUERY).matches;
    const send = (to: CameraHome, transition: boolean) => {
      const pose = orbitPose(
        to.azimuth,
        isLargeViewport ? START_DISTANCE.large : START_DISTANCE.small,
      );
      sendHome(controls, clock, pose, transition);
      invalidate();
    };
    let previous = placed.current?.home;
    let next = home;
    if (placed.current?.camera !== camera) {
      void controls.setFocalOffset(0, FOCAL_OFFSET_Y, 0, false);
      previous = hasGlided ? DEFAULT_HOME : home;
      next ??= previous;
      send(previous ?? DEFAULT_HOME, false);
    }
    const move = homeMove(
      previous,
      home,
      window.matchMedia(REDUCED_MOTION_QUERY).matches,
    );
    placed.current = { camera, home: next };
    if (home !== undefined && move !== null) {
      send(home, move.transition);
    }
  }, [camera, clock, hasGlided, home]);

  return (
    <CameraControls
      ref={ref}
      minDistance={MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      minZoom={MIN_ZOOM}
      minPolarAngle={MIN_POLAR}
      maxPolarAngle={MAX_POLAR}
      minAzimuthAngle={-AZIMUTH_LIMIT}
      maxAzimuthAngle={AZIMUTH_LIMIT}
      mouseButtons={ORBIT_MOUSE_BUTTONS}
      touches={ORBIT_TOUCHES}
      {...props}
    />
  );
}
