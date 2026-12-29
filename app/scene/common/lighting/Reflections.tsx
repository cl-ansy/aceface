import { Environment, Lightformer } from "@react-three/drei";

import { EDGE_COLOR } from "@/scene/common/lighting/TableLighting";

const CEILING_COLOR = "#eef6ff";
const SHOE_LIGHT_COLOR = "#fff4e8";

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

/** What shiny things reflect, at every table. */
export default function Reflections() {
  return (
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
  );
}
