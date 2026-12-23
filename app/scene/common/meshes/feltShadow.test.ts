import { describe, expect, it } from "vitest";
import { Mesh, MeshStandardMaterial, PlaneGeometry, ShaderLib } from "three";

import {
  createFeltShadows,
  patchFeltShadowShader,
  SHADOW_STRENGTH_ATTRIBUTE,
} from "@/scene/common/meshes/feltShadow";
import { shadowStandIn } from "@/scene/common/meshes/testing";

const CAPACITY = 12;

function patchedShader() {
  const shader = {
    vertexShader: ShaderLib.basic.vertexShader,
    fragmentShader: ShaderLib.basic.fragmentShader,
    uniforms: {},
  };
  patchFeltShadowShader(shader);
  return shader;
}

describe("patchFeltShadowShader", () => {
  it("passes each instance's strength to the shader", () => {
    expect(patchedShader().vertexShader).toContain(
      `vShadowStrength = ${SHADOW_STRENGTH_ATTRIBUTE};`,
    );
  });

  it("scales the shadow's alpha by the strength", () => {
    expect(patchedShader().fragmentShader).toContain(
      "diffuseColor.a *= vShadowStrength;",
    );
  });
});

describe("createFeltShadows", () => {
  it("draws no shadow until a piece is placed", () => {
    expect(createFeltShadows(shadowStandIn(), CAPACITY).mesh.count).toBe(0);
  });

  it("gives every slot a strength", () => {
    expect(createFeltShadows(shadowStandIn(), CAPACITY).strengths.count).toBe(
      CAPACITY,
    );
  });

  it("leaves the model's geometry without a strength attribute", () => {
    const shadow = shadowStandIn();

    createFeltShadows(shadow, CAPACITY);

    expect(shadow.geometry.hasAttribute(SHADOW_STRENGTH_ATTRIBUTE)).toBe(false);
  });

  it("throws for a shadow model with no texture", () => {
    const untextured = new Mesh(
      new PlaneGeometry(),
      new MeshStandardMaterial(),
    );

    expect(() => createFeltShadows(untextured, CAPACITY)).toThrow(
      /no shadow texture/,
    );
  });
});
