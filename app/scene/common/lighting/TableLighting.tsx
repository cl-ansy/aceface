import { useState } from "react";
import { Object3D } from "three";

import { TABLE } from "@/lib/table";

const LAMP_COLOR = "#fffaf3";
export const EDGE_COLOR = "#3ee8ff";

const LAMP_POSITION = [-4, 38, 10] as const;
const LAMP_TARGET = [0, TABLE.feltY, 0] as const;
const LAMP_INTENSITY = 2.6;
// Wide enough to light the stools, whose shadows it casts too.
const LAMP_ANGLE = 0.55;
const LAMP_PENUMBRA = 0.7;
const SHADOW_MAP_SIZE = 2048;
const SHADOW_NEAR = 5;
const SHADOW_FAR = 70;
const SHADOW_NORMAL_BIAS = 0.03;

const LEFT_EDGE_POSITION = [-30, 8, 10] as const;
const LEFT_EDGE_INTENSITY = 0.4;
const RIGHT_EDGE_POSITION = [30, 8, 10] as const;
const RIGHT_EDGE_INTENSITY = 0.5;

/** A lamp over the table, and a little colour from either side. */
export default function TableLighting() {
  const [lampTarget] = useState(() => new Object3D());

  return (
    <>
      {/* three aims a light by its target's world matrix, which only an object in the scene keeps up to date. */}
      <primitive object={lampTarget} position={LAMP_TARGET} />
      <spotLight
        target={lampTarget}
        position={LAMP_POSITION}
        color={LAMP_COLOR}
        intensity={LAMP_INTENSITY}
        angle={LAMP_ANGLE}
        penumbra={LAMP_PENUMBRA}
        decay={0}
        castShadow
        shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]}
        shadow-normalBias={SHADOW_NORMAL_BIAS}
        shadow-camera-near={SHADOW_NEAR}
        shadow-camera-far={SHADOW_FAR}
      />
      <directionalLight
        position={LEFT_EDGE_POSITION}
        color={EDGE_COLOR}
        intensity={LEFT_EDGE_INTENSITY}
      />
      <directionalLight
        position={RIGHT_EDGE_POSITION}
        color={EDGE_COLOR}
        intensity={RIGHT_EDGE_INTENSITY}
      />
    </>
  );
}
