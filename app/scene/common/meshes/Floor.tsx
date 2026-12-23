const FLOOR_SIZE = 400;
export const FLOOR_COLOR = "#222a30";
const FLOOR_ROUGHNESS = 0.9;
export const ROOM_COLOR = "#070b0e";
// The table stays nearly clear of the fog with the camera at MAX_DISTANCE.
const FOG_NEAR = 55;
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
