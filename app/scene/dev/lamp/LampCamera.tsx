import { useLayoutEffect } from "react";
import { Vector3 } from "three";
import type { Camera } from "three";
import { useThree } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import TableCamera from "@/scene/common/cameras/TableCamera";
import { DEFAULT_AZIMUTH } from "@/scene/common/cameras/orbit";
import TableControls from "@/scene/common/controls/TableControls";
import { lampViewAtom } from "@/scene/dev/lamp/lampAtoms";
import type { LampView } from "@/scene/dev/lamp/lampAtoms";

type FixedPose = { readonly position: Vector3; readonly target: Vector3 };

const SEAT_POSITION = new Vector3(-0.007, 16.21, 6.23);

/** The cameras of aceface-assets' renders, whose field of view is the game's. */
const POSES: Readonly<Record<Exclude<LampView, "orbit">, FixedPose>> = {
  seat: {
    position: SEAT_POSITION,
    target: SEAT_POSITION.clone().add(new Vector3(0, -0.7771, -0.6293)),
  },
  close: {
    position: new Vector3(1.5, 14.5, 9.5),
    target: new Vector3(1.5, 9.4, 3.2),
  },
};

function stand(camera: Camera, { position, target }: FixedPose): void {
  camera.position.copy(position);
  camera.lookAt(target);
}

function FixedCamera({ pose }: { readonly pose: FixedPose }) {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    stand(camera, pose);
    invalidate();
  }, [camera, invalidate, pose]);
  return null;
}

/** A render's camera, or the game's own controls. */
export function LampCamera() {
  const view = useAtomValue(lampViewAtom);
  return (
    <>
      <TableCamera />
      {view === "orbit" ? (
        <TableControls homeAzimuth={DEFAULT_AZIMUTH} />
      ) : (
        <FixedCamera pose={POSES[view]} />
      )}
    </>
  );
}
