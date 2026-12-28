import { describe, expect, it } from "vitest";
import {
  BufferGeometry,
  Material,
  Mesh,
  MeshStandardMaterial,
  Texture,
} from "three";

import {
  STOOL_MESH,
  TABLE_MESHES,
} from "@/scene/common/meshes/gltf/tableModel";
import { LOOK_NAMES, LOOKS, materialFor } from "@/scene/dev/looks/looks";

const DRESSED_MESHES = [...TABLE_MESHES, STOOL_MESH];
const DRESSED_LOOKS = LOOK_NAMES.filter((name) => LOOKS[name] !== null);
const CASES = DRESSED_LOOKS.flatMap((look) =>
  DRESSED_MESHES.map((mesh) => ({ look, mesh })),
);

function modelMesh(name: string): Mesh {
  const mesh = new Mesh(
    new BufferGeometry(),
    new MeshStandardMaterial({ map: new Texture() }),
  );
  mesh.name = name;
  return mesh;
}

describe("materialFor", () => {
  it.each(DRESSED_MESHES)(
    "leaves %s its own material in the pack look",
    (name) => {
      const mesh = modelMesh(name);

      expect(materialFor(LOOKS.pack, mesh)).toBe(mesh.material);
    },
  );

  it.each(CASES)(
    "gives $mesh a material in the $look look",
    ({ look, mesh }) => {
      expect(materialFor(LOOKS[look], modelMesh(mesh))).toBeInstanceOf(
        Material,
      );
    },
  );

  it.each(CASES)(
    "never gives $mesh the model's own in the $look look",
    ({ look, mesh: name }) => {
      const mesh = modelMesh(name);

      expect(materialFor(LOOKS[look], mesh)).not.toBe(mesh.material);
    },
  );
});

describe("createFloorMaterial", () => {
  it.each(DRESSED_LOOKS)(
    "gives a new material each time in the %s look",
    (name) => {
      const look = LOOKS[name];

      expect(look?.createFloorMaterial()).not.toBe(look?.createFloorMaterial());
    },
  );
});
