import { useRef } from "react";
import type { Group } from "three";
import { useFrame } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { useSceneMounted } from "@/scene/common/timeline/useSceneMounted";
import ModelMesh from "@/scene/common/meshes/ModelMesh";
import { useRouletteModel } from "@/scene/roulette/pieces/useRouletteModel";
import type { SpinFrame } from "@/scene/roulette/timeline/spin";
import { rouletteTimelineAtom } from "@/state/rouletteAtoms";

const { x: WHEEL_X, y: WHEEL_Y, z: WHEEL_Z } = ROULETTE_TABLE.wheel;

function placeWheel(
  wheel: Group,
  ball: Group,
  { wheelAngle, ball: position }: SpinFrame,
): void {
  wheel.rotation.y = wheelAngle;
  ball.visible = position !== null;
  if (position !== null) {
    const { angle, radius, y } = position;
    ball.position.set(
      WHEEL_X + Math.sin(angle) * radius,
      y,
      WHEEL_Z + Math.cos(angle) * radius,
    );
  }
}

/**
 * Turns the wheel and runs the ball. It moves groups round them, since the
 * GLB's nodes keep meshopt's dequantization in their own transforms.
 */
export default function RoulettePlayer() {
  const { wheel, ball } = useRouletteModel();
  const timeline = useAtomValue(rouletteTimelineAtom);
  useSceneMounted(timeline);
  const wheelGroup = useRef<Group>(null);
  const ballGroup = useRef<Group>(null);

  useFrame(({ invalidate }) => {
    if (
      timeline === null ||
      wheelGroup.current === null ||
      ballGroup.current === null
    ) {
      return;
    }
    const now = performance.now();
    const isMoving = timeline.advance(now);
    placeWheel(wheelGroup.current, ballGroup.current, timeline.wheel(now));
    if (isMoving) {
      invalidate();
    }
  });

  return (
    <>
      <group ref={wheelGroup} position={[WHEEL_X, WHEEL_Y, WHEEL_Z]}>
        <ModelMesh mesh={wheel} />
      </group>
      <group ref={ballGroup} visible={false}>
        <ModelMesh mesh={ball} />
      </group>
    </>
  );
}
