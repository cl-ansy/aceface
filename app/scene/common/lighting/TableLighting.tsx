import { Environment, Lightformer } from "@react-three/drei";

const KEY_LIGHT_POSITION = [10, 30, 15] as const;
const KEY_LIGHT_INTENSITY = 1.5;
const SHADOW_MAP_SIZE = 2048;
// Half the width of the shadow camera's view, enough for the table and the
// stools around it.
const SHADOW_EXTENT = 22;
const SHADOW_FAR = 70;
const SHADOW_NORMAL_BIAS = 0.03;

const ENVIRONMENT_RESOLUTION = 256;
const CEILING_HEIGHT = 15;
const CEILING_SIZE = 30;
const CEILING_INTENSITY = 0.8;
const WALL_DISTANCE = 20;
const WALL_SIZE = 20;
const WALL_INTENSITY = 0.3;
// The shoe's mouth leans up toward the players' left, and the black card back
// at it shows mostly what it reflects, which from most seats is the gap
// between the ceiling and the left wall. This fills it.
const SHOE_LIGHT_POSITION = [-19, 9, 10] as const;
const SHOE_LIGHT_SIZE = 16;
const SHOE_LIGHT_INTENSITY = 1.6;

export default function TableLighting() {
  return (
    <>
      <directionalLight
        position={KEY_LIGHT_POSITION}
        intensity={KEY_LIGHT_INTENSITY}
        castShadow
        shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]}
        shadow-normalBias={SHADOW_NORMAL_BIAS}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[
            -SHADOW_EXTENT,
            SHADOW_EXTENT,
            SHADOW_EXTENT,
            -SHADOW_EXTENT,
            1,
            SHADOW_FAR,
          ]}
        />
      </directionalLight>

      <Environment resolution={ENVIRONMENT_RESOLUTION}>
        <Lightformer
          position={[0, CEILING_HEIGHT, 0]}
          rotation-x={Math.PI / 2}
          scale={CEILING_SIZE}
          intensity={CEILING_INTENSITY}
        />
        <Lightformer
          position={[WALL_DISTANCE, 0, 0]}
          rotation-y={-Math.PI / 2}
          scale={WALL_SIZE}
          intensity={WALL_INTENSITY}
        />
        <Lightformer
          position={[-WALL_DISTANCE, 0, 0]}
          rotation-y={Math.PI / 2}
          scale={WALL_SIZE}
          intensity={WALL_INTENSITY}
        />
        <Lightformer
          position={SHOE_LIGHT_POSITION}
          target={[0, 0, 0]}
          scale={SHOE_LIGHT_SIZE}
          intensity={SHOE_LIGHT_INTENSITY}
        />
      </Environment>
    </>
  );
}
