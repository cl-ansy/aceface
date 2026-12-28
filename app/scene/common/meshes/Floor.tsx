import { useEffect, useMemo } from "react";

import { MAX_DISTANCE } from "@/scene/common/cameras/orbit";
import { useLook } from "@/scene/dev/looks/useLook";

const FLOOR_SIZE = 400;
export const FLOOR_COLOR = "#222a30";
const FLOOR_ROUGHNESS = 0.9;
export const ROOM_COLOR = "#070b0e";
// Keeps the table nearly clear of the fog with the camera all the way out.
const FOG_MARGIN = 5;
const FOG_NEAR = MAX_DISTANCE + FOG_MARGIN;
const FOG_FAR = 100;

/** The floor under the lamp, which fades into the dark of the room before its edge. */
export default function Floor() {
  const look = useLook();
  const roomColor = look?.roomColor ?? ROOM_COLOR;
  const lookMaterial = useMemo(
    () => look?.createFloorMaterial() ?? null,
    [look],
  );
  useEffect(() => () => lookMaterial?.dispose(), [lookMaterial]);
  return (
    <>
      <color attach="background" args={[roomColor]} />
      <fog attach="fog" args={[roomColor, FOG_NEAR, FOG_FAR]} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[FLOOR_SIZE, FLOOR_SIZE]} />
        {lookMaterial === null ? (
          <meshStandardMaterial
            color={FLOOR_COLOR}
            roughness={FLOOR_ROUGHNESS}
          />
        ) : (
          <primitive
            key={lookMaterial.uuid}
            object={lookMaterial}
            attach="material"
          />
        )}
      </mesh>
    </>
  );
}
