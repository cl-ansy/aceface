import { useLayoutEffect } from "react";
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
import { useFrame, useThree } from "@react-three/fiber";

import {
  LAMP_COLOR,
  LAMP_SIDES,
  LAMP_TARGET,
  reflectedBrightness,
  REFLECTED_WIDTH,
} from "@/scene/common/lighting/lamp";
import { lampLevel } from "@/scene/common/lighting/lampLevel";

const REFLECTED_THICKNESS = 0.1;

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

/** What shiny things reflect at every table: the lamp over it, and nothing else. */
export default function Reflections() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const target = lampEnvironment(gl);
    setEnvironment(scene, target.texture);
    invalidate();
    return () => {
      setEnvironment(scene, null);
      target.dispose();
    };
  }, [gl, scene, invalidate]);
  useFrame((state) => {
    state.scene.environmentIntensity = lampLevel.value;
  });
  return null;
}
