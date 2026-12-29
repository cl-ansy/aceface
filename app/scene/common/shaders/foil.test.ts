import { describe, expect, it } from "vitest";
import { ShaderLib } from "three";

import { CARD_BACK_FOIL } from "@/scene/common/meshes/cardLayer";
import type { Foil } from "@/scene/common/shaders/foil";
import { patchFoilShader } from "@/scene/common/shaders/foil";

function standardShader() {
  return {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
    uniforms: {},
  };
}

function patchedStandardShader(foil: Foil = CARD_BACK_FOIL) {
  const shader = standardShader();
  patchFoilShader(shader, foil);
  return shader;
}

describe("patchFoilShader", () => {
  it("passes the camera's direction to the fragment shader", () => {
    expect(patchedStandardShader().vertexShader).toContain(
      "vFoilView = ( cameraPosition",
    );
  });

  it.each(["vertexShader", "fragmentShader"] as const)(
    "declares the camera's direction in the %s",
    (stage) => {
      expect(patchedStandardShader()[stage]).toContain(
        "varying vec3 vFoilView;",
      );
    },
  );

  it("adds the gold's own light", () => {
    expect(patchedStandardShader().fragmentShader).toContain(
      "totalEmissiveRadiance += foil",
    );
  });

  it("leaves that light out when it doesn't glow", () => {
    const shader = standardShader();

    patchFoilShader(shader, CARD_BACK_FOIL, false);

    expect(shader.fragmentShader).not.toContain("totalEmissiveRadiance +=");
  });

  it("throws when a chunk it replaces is missing", () => {
    const shader = {
      ...standardShader(),
      fragmentShader: ShaderLib.standard.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "",
      ),
    };

    expect(() => {
      patchFoilShader(shader, CARD_BACK_FOIL);
    }).toThrow("emissivemap_fragment");
  });
});
