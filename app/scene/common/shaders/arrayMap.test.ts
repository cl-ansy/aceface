import { describe, expect, it } from "vitest";
import { CompressedArrayTexture, RGBA_ASTC_4x4_Format, ShaderLib } from "three";

import type { ArrayMapLayer } from "@/scene/common/shaders/arrayMap";
import { patchArrayMapShader } from "@/scene/common/shaders/arrayMap";

const LAYER_COUNT = 53;
const ATTRIBUTE = "pieceLayer";
const FIXED_LAYER = 52;

function arrayTexture(): CompressedArrayTexture {
  return new CompressedArrayTexture(
    [],
    1,
    1,
    LAYER_COUNT,
    RGBA_ASTC_4x4_Format,
  );
}

function standardShader() {
  return {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
    uniforms: {},
  };
}

function patchedStandardShader(layer: ArrayMapLayer) {
  const shader = standardShader();
  patchArrayMapShader(shader, arrayTexture(), layer);
  return shader;
}

describe("patchArrayMapShader", () => {
  it("samples the instance's layer", () => {
    expect(
      patchedStandardShader({ attribute: ATTRIBUTE }).fragmentShader,
    ).toContain("texture( arrayMap, vec3( vArrayMapUv, vArrayMapLayer ) )");
  });

  it("samples a fixed layer", () => {
    expect(
      patchedStandardShader({ fixed: FIXED_LAYER }).fragmentShader,
    ).toContain(`texture( arrayMap, vec3( vArrayMapUv, ${FIXED_LAYER}.0 ) )`);
  });

  it("passes the instance's layer to the fragment shader", () => {
    expect(
      patchedStandardShader({ attribute: ATTRIBUTE }).vertexShader,
    ).toContain(`vArrayMapLayer = ${ATTRIBUTE};`);
  });

  it("binds the texture array to the arrayMap uniform", () => {
    const texture = arrayTexture();
    const shader = standardShader();

    patchArrayMapShader(shader, texture, { attribute: ATTRIBUTE });

    expect(shader.uniforms).toHaveProperty("arrayMap", { value: texture });
  });

  it.each(["vertexShader", "fragmentShader"] as const)(
    "declares the instance's layer in the %s",
    (stage) => {
      expect(patchedStandardShader({ attribute: ATTRIBUTE })[stage]).toContain(
        "flat varying float vArrayMapLayer;",
      );
    },
  );

  it("throws when a chunk it replaces is missing", () => {
    const shader = {
      ...standardShader(),
      fragmentShader: ShaderLib.standard.fragmentShader.replace(
        "#include <map_fragment>",
        "",
      ),
    };

    expect(() => {
      patchArrayMapShader(shader, arrayTexture(), { attribute: ATTRIBUTE });
    }).toThrow("map_fragment");
  });
});
