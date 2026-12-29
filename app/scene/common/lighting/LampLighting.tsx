import { useLayoutEffect, useState } from "react";
import {
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PMREMGenerator,
  Scene,
} from "three";
import type { Texture, WebGLRenderer, WebGLRenderTarget } from "three";
import { useThree } from "@react-three/fiber";

import TableLighting from "@/scene/common/lighting/TableLighting";
import {
  LAMP_COLOR,
  LAMP_RIGS,
  LAMP_SIDES,
  LAMP_TARGET,
  reflectedBrightness,
  REFLECTED_WIDTH,
} from "@/scene/common/lighting/lamp";
import type {
  LampLight,
  LampRig,
  LampSpot,
} from "@/scene/common/lighting/lamp";

const REFLECTED_THICKNESS = 0.1;
const SHADOW_NEAR = 20;
const SHADOW_FAR = 75;
const SHADOW_NORMAL_BIAS = 0.025;

/** What the lamp looks like from the middle of the felt, with nothing else in the room. */
function lampEnvironment(gl: WebGLRenderer): WebGLRenderTarget {
  const room = new Scene();
  room.background = new Color(0, 0, 0);
  const sides = LAMP_SIDES.map((side) => {
    const mesh = new Mesh(
      side.along === "x"
        ? new BoxGeometry(side.length, REFLECTED_THICKNESS, REFLECTED_WIDTH)
        : new BoxGeometry(REFLECTED_WIDTH, REFLECTED_THICKNESS, side.length),
      new MeshBasicMaterial({
        color: LAMP_COLOR.clone().multiplyScalar(reflectedBrightness(side)),
      }),
    );
    mesh.position.set(...side.centre);
    room.add(mesh);
    return mesh;
  });
  const generator = new PMREMGenerator(gl);
  const [x, y, z] = LAMP_TARGET;
  const target = generator.fromScene(room, 0, 1, 100, {
    position: new Object3D().position.set(x, y, z),
  });
  generator.dispose();
  for (const { geometry, material } of sides) {
    geometry.dispose();
    material.dispose();
  }
  return target;
}

function setEnvironment(scene: Scene, environment: Texture | null): void {
  scene.environment = environment;
}

/** Stands in for `Reflections` while it's mounted. */
function LampReflections() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const before = scene.environment;
    const target = lampEnvironment(gl);
    setEnvironment(scene, target.texture);
    invalidate();
    return () => {
      setEnvironment(scene, before);
      target.dispose();
    };
  }, [gl, scene, invalidate]);
  return null;
}

function Spot({
  spot,
  rig,
}: {
  readonly spot: LampSpot;
  readonly rig: LampRig;
}) {
  const [target] = useState(() => new Object3D());
  return (
    <>
      {/* In the scene, which keeps its world matrix up to date. */}
      <primitive object={target} position={LAMP_TARGET} />
      <spotLight
        target={target}
        position={spot.position}
        color={LAMP_COLOR}
        intensity={spot.candela}
        angle={rig.angle}
        penumbra={rig.penumbra}
        castShadow
        shadow-mapSize={[rig.shadowMapSize, rig.shadowMapSize]}
        shadow-focus={rig.shadowFocus}
        shadow-radius={rig.shadowRadius}
        shadow-normalBias={SHADOW_NORMAL_BIAS}
        shadow-camera-near={SHADOW_NEAR}
        shadow-camera-far={SHADOW_FAR}
      />
    </>
  );
}

/** Today's lights, or the lamp's: its spotlights and its shape in what shines. */
export function LampLighting({ light }: { readonly light: LampLight }) {
  if (light === "today") {
    return <TableLighting />;
  }
  const rig = LAMP_RIGS[light];
  return (
    <>
      <LampReflections />
      {rig.spots.map((spot) => (
        <Spot key={spot.name} spot={spot} rig={rig} />
      ))}
    </>
  );
}
