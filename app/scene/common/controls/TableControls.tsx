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
import {
  MIN_ZOOM,
  ORBIT_MOUSE_BUTTONS,
  ORBIT_TOUCHES,
} from "@/scene/common/controls/orbitInputs";
import { sendHome } from "@/scene/common/controls/sendHome";
import { landingAtom } from "@/state/lobbyScene";

type Placed = {
  readonly camera: Camera;
  readonly azimuth: number | undefined;
};

/**
 * Orbits the rail centre, so a drag swings the camera along the rail facing
 * the dealer. `homeAzimuth` is the view to start from, undefined until it's
 * known, and the camera moves there again only when it changes. A camera that
 * glided here is at the default view, and eases to that one.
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
    const send = (azimuth: number | undefined, transition: boolean) => {
      const pose = orbitPose(
        azimuth ?? DEFAULT_AZIMUTH,
        isLargeViewport ? START_DISTANCE.large : START_DISTANCE.small,
      );
      sendHome(controls, clock, pose, transition);
      invalidate();
    };
    let previousAzimuth = placed.current?.azimuth;
    let nextAzimuth = homeAzimuth;
    if (placed.current?.camera !== camera) {
      void controls.setFocalOffset(0, FOCAL_OFFSET_Y, 0, false);
      previousAzimuth = hasGlided ? DEFAULT_AZIMUTH : homeAzimuth;
      nextAzimuth ??= previousAzimuth;
      send(previousAzimuth, false);
    }
    const move = homeMove(
      previousAzimuth,
      homeAzimuth,
      window.matchMedia(REDUCED_MOTION_QUERY).matches,
    );
    placed.current = { camera, azimuth: nextAzimuth };
    if (move !== null) {
      send(homeAzimuth, move.transition);
    }
  }, [camera, clock, hasGlided, homeAzimuth]);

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
