import { describe, expect, it } from "vitest";
import {
  BufferGeometry,
  Mesh,
  MeshStandardMaterial,
  ShaderLib,
  Vector2,
  Vector4,
} from "three";

import { SPOTS } from "@aceface/engine/roulette";

import { outsideBox, pocketBox, spotPoint } from "@/lib/rouletteSpots";
import { CHIP_DIAMETER } from "@/scene/common/meshes/chipModel";
import {
  createFeltLight,
  MAX_LIT_BOXES,
  MAX_OUTLINED_BOXES,
  patchFeltLightShader,
} from "@/scene/roulette/pieces/feltLight";
import { LAYOUT_CHIP_SCALE } from "@/scene/roulette/pieces/layoutChips";

function standardShader(): Parameters<typeof patchFeltLightShader>[0] {
  return {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
    uniforms: {},
  };
}

function litFelt() {
  const felt = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
  return { felt, ...createFeltLight(felt) };
}

describe("the felt's light", () => {
  it("has room for every number of any bet", () => {
    expect(Math.max(...SPOTS.map(({ pockets }) => pockets.length))).toBe(
      MAX_LIT_BOXES,
    );
  });

  it("has room for a line round every number of a bet on the numbers", () => {
    const inside = SPOTS.filter((spot) => outsideBox(spot) === null);

    expect(Math.max(...inside.map(({ pockets }) => pockets.length))).toBe(
      MAX_OUTLINED_BOXES,
    );
  });

  it("gives its shader the boxes to outline, and how thickly", () => {
    const { light, uniforms } = litFelt();

    light({ lit: [], outlined: [pocketBox("17")], ring: null, outlinePx: 3 });

    expect(uniforms).toMatchObject({
      litBoxCount: { value: 0 },
      outlinedBoxCount: { value: 1 },
      outlinePx: { value: 3 },
    });
  });

  it("starts with nothing lit", () => {
    expect(litFelt().uniforms).toHaveProperty("litBoxCount.value", 0);
  });

  it("gives a shader it has patched each box it lights", () => {
    const { light, uniforms: feltUniforms } = litFelt();
    const shader = standardShader();
    patchFeltLightShader(shader, feltUniforms);
    const { uniforms } = shader;
    const { minX, minZ, maxX, maxZ } = pocketBox("17");

    light({ lit: [pocketBox("17")], outlined: [], ring: null, outlinePx: 0 });

    expect(uniforms).toMatchObject({ litBoxCount: { value: 1 } });
    expect(uniforms).toHaveProperty(
      "litBoxes.value.0",
      new Vector4(minX, minZ, maxX, maxZ),
    );
  });

  it("puts the ring where its spot's chip stands", () => {
    const { light, uniforms } = litFelt();
    const { x, z } = spotPoint("16-17-18");

    light({ lit: [], outlined: [], ring: { x, z }, outlinePx: 2 });

    expect(uniforms).toHaveProperty("ringCenter.value", new Vector2(x, z));
  });

  it("draws the ring wider than the chip that stands in it", () => {
    const { light, uniforms } = litFelt();

    light({ lit: [], outlined: [], ring: spotPoint("17"), outlinePx: 2 });

    expect(uniforms.ringRadius.value).toBeGreaterThan(
      (CHIP_DIAMETER * LAYOUT_CHIP_SCALE) / 2,
    );
  });

  it("takes the ring away when nothing is aimed at", () => {
    const { light, uniforms } = litFelt();
    light({ lit: [], outlined: [], ring: spotPoint("17"), outlinePx: 2 });

    light({ lit: [], outlined: [], ring: null, outlinePx: 2 });

    expect(uniforms.ringRadius.value).toBe(0);
  });

  it("leaves the model's own material as it was", () => {
    const { felt, material } = litFelt();

    expect(felt.material).not.toBe(material);
  });

  it("keeps the felt's print", () => {
    const shader = standardShader();

    patchFeltLightShader(shader, litFelt().uniforms);

    expect(shader.fragmentShader).toContain("#include <map_fragment>");
  });
});
