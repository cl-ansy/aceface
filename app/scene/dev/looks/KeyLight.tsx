const SHADOW_MAP_SIZE = 2048;
const SHADOW_NORMAL_BIAS = 0.03;
// Takes in the table and the stools round it.
const SHADOW_REACH = 24;
const SHADOW_NEAR = 1;
const SHADOW_FAR = 90;

/** One white light from far off that lights everything alike and casts the table's shadows. */
export default function KeyLight({
  position,
  intensity,
}: {
  readonly position: readonly [number, number, number];
  readonly intensity: number;
}) {
  return (
    <directionalLight
      position={position}
      intensity={intensity}
      castShadow
      shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]}
      shadow-normalBias={SHADOW_NORMAL_BIAS}
    >
      <orthographicCamera
        attach="shadow-camera"
        args={[
          -SHADOW_REACH,
          SHADOW_REACH,
          SHADOW_REACH,
          -SHADOW_REACH,
          SHADOW_NEAR,
          SHADOW_FAR,
        ]}
      />
    </directionalLight>
  );
}
