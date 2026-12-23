const FLOOR_SIZE = 200;
export const FLOOR_COLOR = "#2b2420";
const FLOOR_ROUGHNESS = 0.9;

// The background matches the floor, so the floor's far edge doesn't show when
// the camera pulls back.
export default function Floor() {
  return (
    <>
      <color attach="background" args={[FLOOR_COLOR]} />
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[FLOOR_SIZE, FLOOR_SIZE]} />
        <meshStandardMaterial color={FLOOR_COLOR} roughness={FLOOR_ROUGHNESS} />
      </mesh>
    </>
  );
}
