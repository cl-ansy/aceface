import { describe, expect, it } from "vitest";
import {
  BufferGeometry,
  CompressedArrayTexture,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RGBA_ASTC_4x4_Format,
  ShaderLib,
} from "three";

import { CHIP_DENOMINATIONS } from "@/lib/chips";
import {
  CHIP_FOIL,
  CHIP_LAYER_ATTRIBUTE,
  createChipInstances,
  createChipMaterial,
  patchChipShader,
} from "@/scene/blackjack/pieces/chipInstances";

const CAPACITY = 12;

function chipTexture(): CompressedArrayTexture {
  return new CompressedArrayTexture(
    [],
    1,
    1,
    CHIP_DENOMINATIONS.length,
    RGBA_ASTC_4x4_Format,
  );
}

function modelChip(): Mesh {
  return new Mesh(new BufferGeometry(), new MeshStandardMaterial());
}

describe("patchChipShader", () => {
  it("passes chipLayer to the shader", () => {
    const shader = {
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
      uniforms: {},
    };

    patchChipShader(shader, chipTexture());

    expect(shader.vertexShader).toContain(
      `vArrayMapLayer = ${CHIP_LAYER_ATTRIBUTE};`,
    );
  });

  it("prints the mark in the chip's foil", () => {
    const shader = {
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
      uniforms: {},
    };

    patchChipShader(shader, chipTexture());

    expect(shader.fragmentShader).toContain(CHIP_FOIL.mask);
  });
});

describe("createChipMaterial", () => {
  it("rejects a chip without a standard material", () => {
    const chip = new Mesh(new BufferGeometry(), new MeshBasicMaterial());

    expect(() => createChipMaterial(chip, chipTexture())).toThrow(
      "standard material",
    );
  });
});

describe("createChipInstances", () => {
  it("gives every instance a layer", () => {
    const { layers } = createChipInstances(
      modelChip(),
      chipTexture(),
      CAPACITY,
    );

    expect(layers.count).toBe(CAPACITY);
  });

  it("leaves the model's geometry without a layer attribute", () => {
    const chip = modelChip();

    createChipInstances(chip, chipTexture(), CAPACITY);

    expect(chip.geometry.hasAttribute(CHIP_LAYER_ATTRIBUTE)).toBe(false);
  });
});
