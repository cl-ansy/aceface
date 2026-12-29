import type { ComponentProps } from "react";
import { PerspectiveCamera } from "@react-three/drei";

/** The camera's height of view, in degrees. */
export const CAMERA_FOV = 50;

/** Past the farthest light on the floor. */
const FAR = 400;

export default function TableCamera(
  props: ComponentProps<typeof PerspectiveCamera>,
) {
  return (
    <PerspectiveCamera
      makeDefault
      fov={CAMERA_FOV}
      near={0.5}
      far={FAR}
      {...props}
    />
  );
}
