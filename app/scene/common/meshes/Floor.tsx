import { MAX_DISTANCE } from "@/scene/common/cameras/orbit";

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
  return (
    <>
      <color attach="background" args={[ROOM_COLOR]} />
      <fog attach="fog" args={[ROOM_COLOR, FOG_NEAR, FOG_FAR]} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[FLOOR_SIZE, FLOOR_SIZE]} />
        <meshStandardMaterial color={FLOOR_COLOR} roughness={FLOOR_ROUGHNESS} />
      </mesh>
    </>
  );
}
