// @vitest-environment happy-dom
import { act } from "react";
import { BoxGeometry, Color, Group, Mesh, MeshBasicMaterial } from "three";
import type { Scene } from "three";
import { advance, createRoot, extend } from "@react-three/fiber";
import type { ReconcilerRoot } from "@react-three/fiber";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { EDGE_LOOK } from "@/lib/lobby";
import { lampLevel } from "@/scene/common/lighting/lampLevel";
import { isMesh } from "@/scene/common/meshes/gltf/useModelNodes";
import { basicMaterial } from "@/scene/common/room/floorLight";
import {
  LOW_EDGE_MESHES,
  LOW_TABLE_MESHES,
  lowMeshes,
} from "@/scene/lobby/lobbyModels";
import { LowTable } from "@/scene/lobby/LowTable";

const BAKED = "#808080";
const FRAME_MS = 16;
const SEAT_LEVEL = 1;

const nodes = Object.fromEntries(
  lowMeshes("roulette").map((name) => [
    name,
    new Mesh(new BoxGeometry(), new MeshBasicMaterial({ color: BAKED })),
  ]),
);

/** As much of a renderer as the scene asks for, since there's no WebGL here. */
const RENDERER = {
  shadowMap: {},
  xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
  setPixelRatio: vi.fn(),
  setSize: vi.fn(),
  render: vi.fn(),
};

let root: ReconcilerRoot<HTMLCanvasElement>;
let scene: Scene;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  extend({ Group, Mesh });
  root = createRoot(document.createElement("canvas"));
  await root.configure({
    gl: () => RENDERER,
    frameloop: "never",
    size: { width: 100, height: 100, top: 0, left: 0 },
  });
  act(() => {
    const store = root.render(
      <LowTable game="roulette" nodes={nodes} isEdgeLit />,
    );
    ({ scene } = store.getState());
  });
});

afterEach(() => {
  act(() => root.unmount());
  lampLevel.value = SEAT_LEVEL;
  vi.unstubAllGlobals();
});

/** The colour one of the table's meshes is drawn in with the lamps this bright. */
function colorAt(level: number, meshName: string): Color {
  lampLevel.value = level;
  advance(FRAME_MS);
  const drawn: Array<Mesh> = [];
  scene.traverse((object) => {
    if (isMesh(object) && object.geometry === nodes[meshName]?.geometry) {
      drawn.push(object);
    }
  });
  const [mesh] = drawn;
  if (mesh === undefined) {
    throw new Error(`${meshName} isn't drawn`);
  }
  return basicMaterial(mesh).color;
}

it.each([0, 1, 2.1, 6.3])(
  "the line under the rail is the same gold with the lamps at %d",
  (level) => {
    expect(colorAt(level, LOW_EDGE_MESHES.roulette).getHexString()).toBe(
      EDGE_LOOK.color.slice(1),
    );
  },
);

it("the table is as bright as the lamps", () => {
  const { r } = colorAt(2, LOW_TABLE_MESHES.roulette);

  expect(r).toBeCloseTo(2 * new Color(BAKED).r);
});
