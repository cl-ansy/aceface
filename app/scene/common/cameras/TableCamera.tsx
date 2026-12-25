import type { ComponentProps } from "react";
import { PerspectiveCamera } from "@react-three/drei";

export default function TableCamera(
  props: ComponentProps<typeof PerspectiveCamera>,
) {
  return (
    <PerspectiveCamera makeDefault fov={50} near={0.5} far={100} {...props} />
  );
}
