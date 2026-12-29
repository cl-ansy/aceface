import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  ShaderLib,
  Texture,
} from "three";
import { expect, it } from "vitest";

import {
  createFloorUniforms,
  lightFloor,
  lightMapping,
  patchFloorShader,
} from "@/scene/common/room/floorLight";

/** As the room's file has one: a unit plane its node scales up, whose map's v goes down as z goes up. */
function lightPlane(): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1]),
      3,
    ),
  );
  geometry.setAttribute(
    "uv",
    new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2),
  );
  const plane = new Mesh(
    geometry,
    new MeshBasicMaterial({ map: new Texture() }),
  );
  plane.scale.setScalar(150);
  return plane;
}

function uniforms() {
  return createFloorUniforms(new Mesh(), {
    blackjack: lightPlane(),
    roulette: lightPlane(),
  });
}

it("finds a place under a table in its light's map", () => {
  const mapping = lightMapping(lightPlane());

  const [x, z] = [75, 75];
  expect([x * mapping.x + mapping.z, z * mapping.y + mapping.w]).toEqual([
    0.75, 0.25,
  ]);
});

it("lights the floor from over each table, by its game", () => {
  const lit = uniforms();

  lightFloor(lit, [
    { game: "roulette", place: { x: -26, z: -21, rotationY: 0 } },
    { game: "blackjack", place: { x: 26, z: -21, rotationY: 0 } },
  ]);

  expect([
    lit.roomTableCount.value,
    lit.isRoulette.value.slice(0, 2),
    lit.roomTables.value.slice(0, 2).map((table) => table.toArray()),
  ]).toEqual([
    2,
    [true, false],
    [
      [-26, -21, 0, 1],
      [26, -21, 0, 1],
    ],
  ]);
});

it("puts out the lamp of a table that's gone", () => {
  const lit = uniforms();
  const place = { x: -26, z: -21, rotationY: 0 };
  lightFloor(lit, [
    { game: "roulette", place },
    { game: "blackjack", place: { ...place, x: 26 } },
  ]);

  lightFloor(lit, [{ game: "roulette", place }]);

  expect(lit.roomTableCount.value).toBe(1);
});

it.each([
  ["Tiles", true],
  ["Brass", true],
  ["Bay", false],
  ["Walkway", false],
] as const)("%s mirrors the lamps: %s", (surface, isMirror) => {
  const shader = {
    vertexShader: ShaderLib.basic.vertexShader,
    fragmentShader: ShaderLib.basic.fragmentShader,
    uniforms: {},
  };

  patchFloorShader(shader, surface, uniforms());

  expect(shader.fragmentShader.includes("* mirroredLamps(")).toBe(isMirror);
});
