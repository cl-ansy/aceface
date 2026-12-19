import { useEffect, useRef } from "react";
import type { ComponentProps } from "react";
import { invalidate, useThree } from "@react-three/fiber";
import { CameraControls } from "@react-three/drei";
import CameraControlsPrimitive from "camera-controls";

import { TABLE_HEIGHT } from "@/lib/constants";

const START_POSITION = [0, 20, 4] as const;
// The felt centre, on the same line of sight as START_POSITION.
const START_TARGET = [0, TABLE_HEIGHT, 0] as const;
// Below START_POSITION's 11.2 from the target, so the start view isn't clamped.
const MIN_DISTANCE = 10;
const MAX_DISTANCE = 50;
const MOUSE_BUTTONS = {
  left: CameraControlsPrimitive.ACTION.NONE,
  right: CameraControlsPrimitive.ACTION.TRUCK,
  wheel: CameraControlsPrimitive.ACTION.DOLLY,
  middle: CameraControlsPrimitive.ACTION.DOLLY,
};

export default function TableControls(
  props: ComponentProps<typeof CameraControls>,
) {
  const ref = useRef<CameraControlsPrimitive>(null);
  const camera = useThree((state) => state.camera);

  // drei builds new controls when TableCamera becomes the default camera,
  // after this component's first effects have run, so the start view is set
  // again for each camera. setLookAt fires no event, so nothing else would
  // ask the demand frameloop for a frame.
  useEffect(() => {
    void ref.current?.setLookAt(...START_POSITION, ...START_TARGET, false);
    invalidate();
  }, [camera]);

  return (
    <CameraControls
      ref={ref}
      minDistance={MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      mouseButtons={MOUSE_BUTTONS}
      {...props}
    />
  );
}
