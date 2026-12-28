import { useState } from "react";
import { Environment, Lightformer } from "@react-three/drei";
import { Object3D } from "three";

import { TABLE } from "@/lib/table";
import { useLook } from "@/scene/dev/looks/useLook";

const LAMP_COLOR = "#fffaf3";
const EDGE_COLOR = "#3ee8ff";
const CEILING_COLOR = "#eef6ff";
const SHOE_LIGHT_COLOR = "#fff4e8";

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

const ENVIRONMENT_RESOLUTION = 256;
const CEILING_HEIGHT = 15;
const CEILING_SIZE = 30;
const CEILING_INTENSITY = 0.3;
const WALL_DISTANCE = 20;
const WALL_SIZE = 20;
const WALL_INTENSITY = 0.25;
// The shoe's mouth leans up toward the players' left, and the black card back
// at it shows mostly what it reflects, which from most seats is the gap
// between the ceiling and the left wall. This fills it.
const SHOE_LIGHT_POSITION = [-19, 9, 10] as const;
const SHOE_LIGHT_SIZE = 16;
const SHOE_LIGHT_INTENSITY = 1.6;

/** A lamp over the table and a little colour from either side. */
function LampLight() {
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

/** The lamp and the edge lights, or a look's own, and what shiny things reflect. */
export default function TableLighting() {
  const look = useLook();

  return (
    <>
      {look === null ? <LampLight /> : look.lights}
      <Environment resolution={ENVIRONMENT_RESOLUTION}>
        <Lightformer
          position={[0, CEILING_HEIGHT, 0]}
          rotation-x={Math.PI / 2}
          scale={CEILING_SIZE}
          color={CEILING_COLOR}
          intensity={CEILING_INTENSITY}
        />
        <Lightformer
          position={[WALL_DISTANCE, 0, 0]}
          rotation-y={-Math.PI / 2}
          scale={WALL_SIZE}
          color={EDGE_COLOR}
          intensity={WALL_INTENSITY}
        />
        <Lightformer
          position={[-WALL_DISTANCE, 0, 0]}
          rotation-y={Math.PI / 2}
          scale={WALL_SIZE}
          color={EDGE_COLOR}
          intensity={WALL_INTENSITY}
        />
        <Lightformer
          position={SHOE_LIGHT_POSITION}
          target={[0, 0, 0]}
          scale={SHOE_LIGHT_SIZE}
          color={SHOE_LIGHT_COLOR}
          intensity={SHOE_LIGHT_INTENSITY}
        />
      </Environment>
    </>
  );
}
