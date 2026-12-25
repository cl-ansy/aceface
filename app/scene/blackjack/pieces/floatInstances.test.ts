import { describe, expect, it } from "vitest";
import {
  BufferGeometry,
  CompressedArrayTexture,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  RGBA_ASTC_4x4_Format,
} from "three";
import type { InstancedBufferAttribute } from "three";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import { createFloatInstances } from "@/scene/blackjack/pieces/floatInstances";
import { rackFloat } from "@/scene/blackjack/pieces/rack";
import { chipLayerIndex } from "@/scene/common/meshes/chipModel";

const CHIP_VERTICES = 3;
const FLOAT_CHIP_VERTICES = 6;

function chipTexture(): CompressedArrayTexture {
  return new CompressedArrayTexture(
    [],
    1,
    1,
    CHIP_DENOMINATIONS.length,
    RGBA_ASTC_4x4_Format,
  );
}

function modelOf(vertices: number): Mesh {
  const geometry = new BufferGeometry().setAttribute(
    "position",
    new Float32BufferAttribute(new Float32Array(vertices * 3), 3),
  );
  return new Mesh(geometry, new MeshStandardMaterial());
}

function floatInstances() {
  return createFloatInstances(
    rackFloat(),
    {
      chip: modelOf(CHIP_VERTICES),
      floatChip: modelOf(FLOAT_CHIP_VERTICES),
    },
    chipTexture(),
  );
}

function layersOf(attribute: InstancedBufferAttribute): ReadonlyArray<number> {
  return Array.from({ length: attribute.count }, (_, index) =>
    attribute.getX(index),
  );
}

describe("rackFloat", () => {
  it("ends each run on its first and last chip", () => {
    const runs = Map.groupBy(rackFloat(), ({ pose }) => pose.x);

    const misplaced = [...runs.values()].filter(
      (run) =>
        run.map(({ runEnd }) => runEnd).join() !==
        run.map((_, index) => index === 0 || index === run.length - 1).join(),
    );

    expect(misplaced).toEqual([]);
  });
});

describe("createFloatInstances", () => {
  it("draws each run's ends with the whole chip", () => {
    const { ends } = floatInstances();

    expect(ends.mesh.geometry.getAttribute("position").count).toBe(
      CHIP_VERTICES,
    );
  });

  it("draws the inner chips with the float chip", () => {
    const { inner } = floatInstances();

    expect(inner.mesh.geometry.getAttribute("position").count).toBe(
      FLOAT_CHIP_VERTICES,
    );
  });

  it("gives every run end its value's layer", () => {
    const { ends } = floatInstances();

    expect(layersOf(ends.layers)).toEqual(
      rackFloat()
        .filter(({ runEnd }) => runEnd)
        .map(({ denomination }) => chipLayerIndex(denomination)),
    );
  });

  it("gives every inner chip its value's layer", () => {
    const { inner } = floatInstances();

    expect(layersOf(inner.layers)).toEqual(
      rackFloat()
        .filter(({ runEnd }) => !runEnd)
        .map(({ denomination }) => chipLayerIndex(denomination)),
    );
  });
});
