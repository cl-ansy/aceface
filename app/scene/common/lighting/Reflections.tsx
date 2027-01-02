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

/** The slate bay under a table, whose wool throws the lamp's light back up at the legs, the stools and the metal. */
const CARPET = {
  width: 42,
  depth: 32,
  /** The wool's average. */
  color: "#34383e",
  /** How much of the lamp's colour falls on it at a seat. */
  light: 0.8,
} as const;

function createCarpet(): Mesh<BoxGeometry, MeshBasicMaterial> {
  return new Mesh(
    new BoxGeometry(CARPET.width, REFLECTED_THICKNESS, CARPET.depth),
    new MeshBasicMaterial({
      color: new Color(CARPET.color)
        .multiply(LAMP_COLOR)
        .multiplyScalar(CARPET.light),
    }),
  );
}

/** What there is to see from the middle of the felt: the lamp, and the carpet it lights. */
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
  const carpet = createCarpet();
  room.add(carpet);
  const generator = new PMREMGenerator(gl);
  const [x, y, z] = LAMP_TARGET;
  const target = generator.fromScene(room, 0, 1, 100, {
    position: new Object3D().position.set(x, y, z),
  });
  generator.dispose();
  for (const { geometry, material } of [...sides, carpet]) {
    geometry.dispose();
    material.dispose();
  }
  return target;
}

function setEnvironment(scene: Scene, environment: Texture | null): void {
  scene.environment = environment;
}

/** What shiny things reflect at every table: the lamp over it and the carpet under it. */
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
